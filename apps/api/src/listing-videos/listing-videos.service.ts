import { randomUUID } from 'node:crypto';
import { getMarketConfig } from '@argus/config';
import { slugify } from '@argus/i18n';
import { listingSlugParam, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { UUID } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { ListingVideo } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';
import { EDITABLE, type ListingStatus } from '../listings/listing-rules.js';
import type { RejectCode } from '../listings/listings.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { StorageService } from '../storage/storage.service.js';
import {
  ownVideoView,
  privateVideoKeys,
  publicVideoKeys,
  reviewVideoView,
  VIDEO_CONTENT_TYPES,
  videoFiles,
  videoUploadPrefix,
} from './listing-video.js';
import { VideoProcessor } from './video-processor.service.js';
import { VideoQueue } from './video.queue.js';

const DAY_SECONDS = 24 * 3600;
const PAGE_SIZE = 20;
/** Onay kuyruğu: taslağın videosu ilan yayına gönderilene kadar bekler. */
export const PENDING_VIDEOS = {
  status: 'PENDING_REVIEW',
  listing: { status: { not: 'DRAFT' } },
} as const;
/** Bu durumdaki videonun yerine doğrudan yenisi yüklenebilir. */
const REPLACEABLE: readonly ListingVideo['status'][] = ['FAILED', 'REJECTED'];

const listingNotFound = () => new AppException('listing.errors.notFound', HttpStatus.NOT_FOUND);
const videoNotFound = () => new AppException('listing.errors.videoNotFound', HttpStatus.NOT_FOUND);
const missing = () =>
  new AppException('listing.errors.videoMissing', HttpStatus.UNPROCESSABLE_ENTITY);
const invalidTransition = () =>
  new AppException('listing.errors.invalidTransition', HttpStatus.CONFLICT);
const exists = () => new AppException('listing.errors.videoExists', HttpStatus.CONFLICT);

/**
 * İlan videosu (rakip 3b, ADR-0123): ilan başına bir video. Yükleme, işleme ve moderatör onayı
 * ilanın kendisini etkilemez; ilan yayında kalır, video onaylanınca görünür.
 */
@Injectable()
export class ListingVideosService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly redis: RedisService,
    private readonly storage: StorageService,
    private readonly processor: VideoProcessor,
    private readonly queue: VideoQueue,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async createUpload(auth: AuthUser, listingId: string, contentType: string, size: number) {
    const listing = await this.editable(auth, listingId);
    this.assertFile(auth.market, contentType, size);
    const current = await this.find(auth.market, listing.id);
    if (current && !REPLACEABLE.includes(current.status)) throw exists();
    await this.countAttempt(auth);
    return this.storage.createUpload(
      `${videoUploadPrefix(auth.market, listing.id)}${randomUUID()}`,
      contentType,
      size,
    );
  }

  /** Yüklenen dosyayı ilana bağlar ve kuyruğa alır; işlenememiş veya reddedilmiş videoyu değiştirir. */
  async register(auth: AuthUser, listingId: string, key: string) {
    const market = auth.market;
    const listing = await this.editable(auth, listingId);
    const prefix = videoUploadPrefix(market, listing.id);
    if (!key.startsWith(prefix) || !UUID.test(key.slice(prefix.length))) throw missing();
    const object = await this.storage.head(key);
    if (!object) throw missing();
    this.assertFile(market, object.contentType, object.size);

    const { video, replaced } = await this.databases.db(market).$transaction(async (tx) => {
      // İlan satırı kilitlenir: aynı anda gelen iki kayıttan biri diğerini görür.
      const { count } = await tx.listing.updateMany({
        where: { id: listing.id, status: listing.status },
        data: { updatedAt: new Date() },
      });
      if (count === 0) throw invalidTransition();
      const current = await tx.listingVideo.findUnique({ where: { listingId: listing.id } });
      if (current && !REPLACEABLE.includes(current.status)) throw exists();
      if (current) await tx.listingVideo.delete({ where: { id: current.id } });
      return {
        video: await tx.listingVideo.create({ data: { listingId: listing.id, uploadKey: key } }),
        replaced: current,
      };
    });
    if (replaced) await this.processor.removeFiles(videoFiles(market, replaced));
    await this.queue.enqueue(market, video.id);
    return { video: await ownVideoView(this.storage, market, video) };
  }

  async view(auth: AuthUser, listingId: string) {
    const listing = await this.owned(auth, listingId);
    return {
      video: await ownVideoView(
        this.storage,
        auth.market,
        await this.find(auth.market, listing.id),
      ),
    };
  }

  async remove(auth: AuthUser, listingId: string): Promise<void> {
    const listing = await this.owned(auth, listingId);
    const video = await this.find(auth.market, listing.id);
    if (!video) throw videoNotFound();
    await this.databases.db(auth.market).listingVideo.deleteMany({ where: { id: video.id } });
    await this.processor.removeFiles(videoFiles(auth.market, video));
  }

  // --- Moderasyon (MODERATOR) ---------------------------------------------------------------

  /** Onay bekleyen videolar, en eskisi önce. */
  async reviewQueue(market: Market, page: number) {
    const rows = await this.databases.db(market).listingVideo.findMany({
      where: PENDING_VIDEOS,
      orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
      skip: page * PAGE_SIZE,
      take: PAGE_SIZE + 1,
      include: { listing: { select: { title: true, status: true } } },
    });
    return {
      items: await Promise.all(
        rows.slice(0, PAGE_SIZE).map(async ({ listing, ...video }) => ({
          listing: { id: video.listingId, title: listing.title, status: listing.status },
          updatedAt: video.updatedAt.toISOString(),
          video: await reviewVideoView(this.storage, market, video),
        })),
      ),
      hasMore: rows.length > PAGE_SIZE,
    };
  }

  /** Onay: dosyalar herkese açık yere kopyalanır, sonra durum değişir. */
  async approve(market: Market, videoId: string, actor: AuthUser, meta: RequestMeta) {
    const video = await this.pending(market, videoId);
    const from = privateVideoKeys(market, video);
    const to = publicVideoKeys(market, video);
    await this.storage.copy(from.video, to.video);
    await this.storage.copy(from.poster, to.poster);
    const done = await this.decide(market, video, actor, meta, { status: 'READY' });
    // Karar sırasında satıcı sildiyse açık kopyalar da kalmaz.
    await this.processor.removeFiles(done ? [from.video, from.poster] : [to.video, to.poster]);
    if (!done) throw invalidTransition();
    await this.notifyOwner(market, video.listingId, 'listingVideoApproved');
  }

  /** Ret: hazır neden ve not (OTHER nedeninde not zorunlu). Yayındaki video da kaldırılabilir. */
  async reject(
    market: Market,
    videoId: string,
    input: { readonly code: RejectCode; readonly note?: string | undefined },
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const note = input.note?.trim() || null;
    if (input.code === 'OTHER' && !note) {
      throw new AppException('listing.errors.rejectNoteRequired', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'note', code: 'too_small' }],
      });
    }
    const video = await this.pending(market, videoId, ['PENDING_REVIEW', 'READY']);
    const done = await this.decide(market, video, actor, meta, {
      status: 'REJECTED',
      rejectCode: input.code,
      rejectNote: note,
    });
    if (!done) throw invalidTransition();
    const { video: open, poster } = publicVideoKeys(market, video);
    const own = privateVideoKeys(market, video);
    // Kareler itiraz için kalır; video ve kapak silinir.
    await this.processor.removeFiles([open, poster, own.video, own.poster]);
    await this.notifyOwner(market, video.listingId, 'listingVideoRejected', {
      code: input.code,
      ...(note ? { note } : {}),
    });
  }

  /** Karar ilan sahibine bildirilir (DSA md. 17); bildirim gitmese de karar geçerlidir. */
  private async notifyOwner(
    market: Market,
    listingId: string,
    type: 'listingVideoApproved' | 'listingVideoRejected',
    reason: { readonly code?: RejectCode; readonly note?: string } = {},
  ): Promise<void> {
    const listing = await this.databases.db(market).listing.findUnique({
      where: { id: listingId },
      select: { sellerId: true, title: true },
    });
    if (!listing) return;
    await this.notifications.notifySafely(
      { market, userId: listing.sellerId },
      {
        type,
        data: {
          listing: listingSlugParam(slugify(listing.title), listingId),
          listingId,
          listingTitle: listing.title,
          ...reason,
        },
      },
    );
  }

  private async decide(
    market: Market,
    video: ListingVideo,
    actor: AuthUser,
    meta: RequestMeta,
    data: {
      readonly status: 'READY' | 'REJECTED';
      readonly rejectCode?: RejectCode;
      readonly rejectNote?: string | null;
    },
  ): Promise<boolean> {
    return this.databases.db(market).$transaction(async (tx) => {
      const { count } = await tx.listingVideo.updateMany({
        where: { id: video.id, status: video.status },
        data: { ...data, reviewedAt: new Date() },
      });
      if (count === 0) return false;
      await this.audit.record(tx, market, {
        action:
          data.status === 'READY'
            ? AUDIT_ACTIONS.listingVideoApproved
            : AUDIT_ACTIONS.listingVideoRejected,
        actorId: actor.userId,
        targetId: video.listingId,
        meta,
        metadata: {
          videoId: video.id,
          ...(data.rejectCode ? { code: data.rejectCode } : {}),
          ...(actor.market !== market ? { actorMarket: actor.market } : {}),
        },
      });
      return true;
    });
  }

  private async pending(
    market: Market,
    id: string,
    statuses: readonly ListingVideo['status'][] = ['PENDING_REVIEW'],
  ): Promise<ListingVideo> {
    const video = UUID.test(id)
      ? await this.databases.db(market).listingVideo.findUnique({ where: { id } })
      : null;
    if (!video) throw videoNotFound();
    if (!statuses.includes(video.status)) throw invalidTransition();
    return video;
  }

  // --- Yardımcılar ---------------------------------------------------------------------------

  private find(market: Market, listingId: string): Promise<ListingVideo | null> {
    return this.databases.db(market).listingVideo.findUnique({ where: { listingId } });
  }

  private assertFile(market: Market, contentType: string, size: number) {
    if (!getMarketConfig(market).listing.video.enabled) {
      throw new AppException('listing.errors.videoDisabled', HttpStatus.CONFLICT);
    }
    if (!(VIDEO_CONTENT_TYPES as readonly string[]).includes(contentType)) {
      throw new AppException('listing.errors.videoTypeInvalid', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'contentType', code: 'invalid_value' }],
      });
    }
    const { maxBytes } = getMarketConfig(market).listing.video;
    if (size <= 0 || size > maxBytes) {
      throw new AppException('listing.errors.videoTooLarge', HttpStatus.BAD_REQUEST, {
        values: { max: Math.floor(maxBytes / (1024 * 1024)) },
        fields: [{ field: 'size', code: 'too_big' }],
      });
    }
  }

  /** Kişi başına günlük yükleme sınırı: dönüştürme sunucuyu yorar. */
  private async countAttempt(auth: AuthUser): Promise<void> {
    let attempts: number;
    try {
      const client = await this.redis.ready();
      const key = `listing-video:${auth.market}:${auth.userId}`;
      attempts = await client.incr(key);
      if (attempts === 1) await client.expire(key, DAY_SECONDS);
    } catch {
      throw new AppException('common.errors.unavailable', HttpStatus.SERVICE_UNAVAILABLE);
    }
    if (attempts > getMarketConfig(auth.market).listing.video.perDay) {
      throw new AppException('listing.errors.videoDailyLimit', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private async owned(auth: AuthUser, id: string) {
    const listing = UUID.test(id)
      ? await this.databases.db(auth.market).listing.findUnique({
          where: { id },
          select: { id: true, sellerId: true, status: true },
        })
      : null;
    if (!listing || listing.sellerId !== auth.userId) throw listingNotFound();
    return listing;
  }

  private async editable(auth: AuthUser, id: string) {
    const listing = await this.owned(auth, id);
    if (!EDITABLE.includes(listing.status as ListingStatus)) throw invalidTransition();
    return listing;
  }
}
