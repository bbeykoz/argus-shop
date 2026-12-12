import { randomUUID } from 'node:crypto';
import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser, actorOf } from '../auth/auth.types.js';
import { CatalogService, UUID, type ListingType } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { StorageService } from '../storage/storage.service.js';
import { ListingModeration } from './listing-moderation.service.js';
import { COMPLETE_REQUIRED, EDITABLE, type ListingStatus } from './listing-rules.js';
import {
  PHOTO_CONTENT_TYPES,
  ownPhotoView,
  photoFiles,
  uploadPrefix,
  type PhotoRow,
} from './listing-photos.js';
import { PhotoProcessor } from './photo-processor.service.js';
import { PhotoQueue } from './photo.queue.js';

const STUCK_AFTER_MS = 10 * 60_000;

const notFound = () => new AppException('listing.errors.notFound', HttpStatus.NOT_FOUND);
const photoNotFound = () => new AppException('listing.errors.photoNotFound', HttpStatus.NOT_FOUND);
const invalidTransition = () =>
  new AppException('listing.errors.invalidTransition', HttpStatus.CONFLICT);

/** Yayın için ilan tipine göre en az hazır fotoğraf (market ayarı). */
export const minPhotos = (market: Market, type: ListingType) =>
  getMarketConfig(market).listing.photos.minByType[type] ?? 0;

/**
 * İlan fotoğrafları (ADR-0013): imzalı yükleme adresi, yüklemenin bildirilmesi ve kuyruğa
 * alınması, silme ve sıralama. İşleme `PhotoProcessor` ile kuyrukta yapılır.
 */
@Injectable()
export class ListingPhotosService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly storage: StorageService,
    private readonly catalog: CatalogService,
    private readonly processor: PhotoProcessor,
    private readonly queue: PhotoQueue,
    private readonly moderation: ListingModeration,
    private readonly audit: AuditService,
  ) {}

  private rules(market: Market) {
    return getMarketConfig(market).listing.photos;
  }

  /** Süreli, imzalı yükleme adresi. Sınır önceden denetlenir (boşuna yükleme olmasın). */
  async createUpload(auth: AuthUser, listingId: string, contentType: string, size: number) {
    const listing = await this.editable(auth, listingId);
    this.assertFile(auth.market, contentType, size);
    await this.assertRoom(auth.market, listing.id);
    const key = `${uploadPrefix(auth.market, listing.id)}${randomUUID()}`;
    return this.storage.createUpload(key, contentType, size);
  }

  /**
   * Yüklenen dosyayı ilana bağlar ve işleme kuyruğuna alır. Elle inceleme modunda yayındaki
   * veya pasif ilana yeni fotoğraf eklenince ilan yeniden incelemeye düşer. Otomatik modda
   * işleyici fotoğrafı tarar; işaret çıkarsa ilanı incelemeye o düşürür.
   */
  async register(auth: AuthUser, listingId: string, key: string) {
    const market = auth.market;
    const listing = await this.editable(auth, listingId);
    const prefix = uploadPrefix(market, listing.id);
    if (!key.startsWith(prefix) || !UUID.test(key.slice(prefix.length))) {
      throw new AppException('listing.errors.photoMissing', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const object = await this.storage.head(key);
    if (!object) {
      throw new AppException('listing.errors.photoMissing', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    this.assertFile(market, object.contentType, object.size);

    const db = this.databases.db(market);
    const toReview =
      this.moderation.reviewMode(market) === 'manual' &&
      (listing.status === 'ACTIVE' || listing.status === 'PASSIVE');
    const photo = await db.$transaction(async (tx) => {
      // İlan satırı kilitlenir: aynı anda gelen kayıtlar sınırı aşamaz, durum değişmişse çakışma.
      const { count } = await tx.listing.updateMany({
        where: { id: listing.id, status: listing.status },
        data: toReview ? { status: 'PENDING_REVIEW' } : { updatedAt: new Date() },
      });
      if (count === 0) throw invalidTransition();
      if (await tx.listingPhoto.findFirst({ where: { uploadKey: key } })) {
        throw new AppException('listing.errors.photoMissing', HttpStatus.UNPROCESSABLE_ENTITY);
      }
      await this.assertRoom(market, listing.id, tx);
      const last = await tx.listingPhoto.findFirst({
        where: { listingId: listing.id },
        orderBy: { sortOrder: 'desc' },
      });
      if (toReview) {
        await tx.listingEvent.create({
          data: {
            listingId: listing.id,
            fromStatus: listing.status,
            toStatus: 'PENDING_REVIEW',
            actorId: actorOf(auth),
            reason: null,
          },
        });
      }
      return tx.listingPhoto.create({
        data: { listingId: listing.id, sortOrder: (last?.sortOrder ?? -1) + 1, uploadKey: key },
      });
    });
    await this.queue.enqueue(market, photo.id);
    return {
      photo: ownPhotoView(this.storage, photo as PhotoRow),
      status: toReview ? 'PENDING_REVIEW' : listing.status,
    };
  }

  /** Fotoğrafı siler. Yayındaki ilan, kategorinin istediği en az fotoğrafın altına inemez. */
  async remove(auth: AuthUser, listingId: string, photoId: string) {
    const market = auth.market;
    const listing = await this.editable(auth, listingId);
    const db = this.databases.db(market);
    const photo = UUID.test(photoId)
      ? ((await db.listingPhoto.findFirst({
          where: { id: photoId, listingId: listing.id },
        })) as PhotoRow | null)
      : null;
    if (!photo) throw photoNotFound();
    if (COMPLETE_REQUIRED.includes(listing.status) && photo.status === 'READY') {
      const category = await this.catalog.listingCategory(market, 'tr', listing.categoryId);
      const min = minPhotos(market, category.listingType);
      const ready = await db.listingPhoto.count({
        where: { listingId: listing.id, status: 'READY' },
      });
      if (ready - 1 < min) {
        throw new AppException('listing.errors.photosRequired', HttpStatus.CONFLICT, {
          values: { min },
        });
      }
    }
    await this.delete(market, photo);
  }

  /**
   * Moderatör, incelemedeki ilandan kurala aykırı fotoğrafı kaldırır (dosyalarıyla). En az
   * fotoğraf sınırı burada denetlenmez: ilan sınırın altına inerse onaylanamaz, reddedilir.
   */
  async removeByModerator(
    market: Market,
    listingId: string,
    photoId: string,
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const db = this.databases.db(market);
    const listing = UUID.test(listingId)
      ? await db.listing.findUnique({ where: { id: listingId } })
      : null;
    if (!listing) throw notFound();
    if (listing.status !== 'PENDING_REVIEW') throw invalidTransition();
    const photo = UUID.test(photoId)
      ? ((await db.listingPhoto.findFirst({
          where: { id: photoId, listingId: listing.id },
        })) as PhotoRow | null)
      : null;
    if (!photo) throw photoNotFound();
    await this.delete(market, photo, async (tx) => {
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.listingPhotoRemoved,
        actorId: actor.userId,
        targetId: listing.id,
        meta,
        metadata: {
          photoId: photo.id,
          ...(actor.market !== market ? { actorMarket: actor.market } : {}),
        },
      });
    });
  }

  /** Fotoğraf satırı, açık işaretleri ve dosyaları. */
  private async delete(
    market: Market,
    photo: PhotoRow,
    after?: (tx: Prisma.TransactionClient) => Promise<void>,
  ) {
    await this.databases.db(market).$transaction(async (tx) => {
      const { count } = await tx.listingPhoto.deleteMany({ where: { id: photo.id } });
      if (count === 0) throw photoNotFound();
      await this.moderation.removePhotoFlags(tx, photo.listingId, photo.id);
      await after?.(tx);
    });
    await this.processor.removeFiles(photoFiles(photo));
  }

  /** Sıralama: ilanın bütün fotoğrafları bir kez; ilk sıradaki vitrin fotoğrafı olur. */
  async reorder(auth: AuthUser, listingId: string, ids: readonly string[]) {
    const listing = await this.editable(auth, listingId);
    const db = this.databases.db(auth.market);
    const photos = await db.listingPhoto.findMany({
      where: { listingId: listing.id },
      select: { id: true },
    });
    const current = new Set(photos.map((p) => p.id));
    if (
      ids.length !== current.size ||
      new Set(ids).size !== ids.length ||
      !ids.every((id) => current.has(id))
    ) {
      throw new AppException('listing.errors.photoOrderInvalid', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'ids', code: 'invalid_value' }],
      });
    }
    await db.$transaction(async (tx) => {
      for (const [sortOrder, id] of ids.entries()) {
        await tx.listingPhoto.updateMany({
          where: { id, listingId: listing.id },
          data: { sortOrder },
        });
      }
    });
  }

  /** Kuyruğa alınamamış veya işlenirken kaybolmuş fotoğrafları yeniden kuyruğa alır. */
  async requeueStuck(market: Market, now = new Date()): Promise<number> {
    const stuck = await this.databases.db(market).listingPhoto.findMany({
      where: { status: 'PROCESSING', updatedAt: { lt: new Date(now.getTime() - STUCK_AFTER_MS) } },
      select: { id: true },
      take: 500,
    });
    for (const photo of stuck) await this.queue.enqueue(market, photo.id);
    return stuck.length;
  }

  private assertFile(market: Market, contentType: string, size: number) {
    if (!(PHOTO_CONTENT_TYPES as readonly string[]).includes(contentType)) {
      throw new AppException('listing.errors.photoTypeInvalid', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'contentType', code: 'invalid_value' }],
      });
    }
    const { maxBytes } = this.rules(market);
    if (size <= 0 || size > maxBytes) {
      throw new AppException('listing.errors.photoTooLarge', HttpStatus.BAD_REQUEST, {
        values: { max: Math.floor(maxBytes / (1024 * 1024)) },
        fields: [{ field: 'size', code: 'too_big' }],
      });
    }
  }

  private async assertRoom(
    market: Market,
    listingId: string,
    db: Pick<ReturnType<DatabaseRouter['db']>, 'listingPhoto'> = this.databases.db(market),
  ) {
    const { max } = this.rules(market);
    const used = await db.listingPhoto.count({
      where: { listingId, status: { in: ['PROCESSING', 'READY'] } },
    });
    if (used >= max) {
      throw new AppException('listing.errors.tooManyPhotos', HttpStatus.CONFLICT, {
        values: { max },
      });
    }
  }

  /** Sahibinin, düzenlenebilir durumdaki ilanı (başkasınınki "bulunamadı"). */
  private async editable(auth: AuthUser, id: string) {
    const listing = UUID.test(id)
      ? await this.databases.db(auth.market).listing.findUnique({ where: { id } })
      : null;
    if (!listing || listing.sellerId !== auth.userId) throw notFound();
    if (!EDITABLE.includes(listing.status as ListingStatus)) throw invalidTransition();
    return listing as typeof listing & { status: ListingStatus };
  }
}
