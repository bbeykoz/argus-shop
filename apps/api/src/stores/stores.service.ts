import { randomUUID } from 'node:crypto';
import { getMarketConfig, STORES_EXCLUDED_ROOTS } from '@argus/config';
import { encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { Store, UserStatus } from '../generated/prisma/client.js';
import { isAway } from '../holiday/holiday-rules.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { variantKey } from '../listings/listing-photos.js';
import { StorageService } from '../storage/storage.service.js';
import {
  AVATAR_TYPES,
  MAX_AVATAR_MEGABYTES,
  type AvatarContentType,
} from '../users/users.service.js';
import { findPlan, isValidSlug } from './store-plan.js';
import { StoreSignalsService } from './store-signals.service.js';
import { StoreSubscriptionsService } from './store-subscriptions.service.js';

export type StoreImage = 'logo' | 'cover';

export interface StoreInput {
  readonly slug: string;
  readonly name: string;
  readonly about?: string | null | undefined;
  readonly city?: string | null | undefined;
}

const MAX_IMAGE_BYTES = MAX_AVATAR_MEGABYTES * 1024 * 1024;
/** İmzalı görsel adresinin ömrü (CDN gelene kadar). */
const IMAGE_URL_TTL_SECONDS = 3600;
export const VISIBLE_STATUSES: UserStatus[] = ['ACTIVE', 'RESTRICTED'];
/** Kapaksız mağaza başlığındaki ürün kolajı (giydirme d1). */
const COLLAGE_SIZE = 4;

const isUniqueViolation = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === 'P2002';
const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);

/**
 * Mağaza vitrini (Faz 8f, ADR-0057): onaylı kurumsal satıcı adres, ad, tanıtım, logo ve kapak
 * belirler. Herkese açık sayfa yalnızca etkin bir abonelik varken görünür; sahibine her zaman.
 */
@Injectable()
export class StoresService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly subscriptions: StoreSubscriptionsService,
    private readonly signals: StoreSignalsService,
  ) {}

  /** Mağazam ekranı: vitrin, kurumsal başvuru durumu, planlar, abonelikler, kota kullanımı. */
  async mine(auth: AuthUser, now = new Date()) {
    const db = this.databases.db(auth.market);
    const [business, store, overview] = await Promise.all([
      db.businessProfile.findUnique({ where: { userId: auth.userId }, select: { status: true } }),
      db.store.findUnique({ where: { userId: auth.userId } }),
      this.subscriptions.overview(auth, now),
    ]);
    return {
      businessStatus: business?.status ?? null,
      store: store ? await this.view(store) : null,
      ...overview,
    };
  }

  /** Vitrini açar veya günceller. Kurumsal başvurusu onaylı olmayan satıcı mağaza açamaz. */
  async save(auth: AuthUser, input: StoreInput, meta: RequestMeta) {
    const db = this.databases.db(auth.market);
    await this.assertBusiness(auth);
    if (!isValidSlug(input.slug)) {
      throw new AppException('profile.errors.storeSlugInvalid', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const data = {
      slug: input.slug,
      name: input.name,
      about: input.about ?? null,
      city: input.city ?? null,
    };
    try {
      await db.$transaction(async (tx) => {
        const previous = await tx.store.findUnique({ where: { userId: auth.userId } });
        await tx.store.upsert({
          where: { userId: auth.userId },
          create: { userId: auth.userId, ...data },
          update: data,
        });
        await this.audit.record(tx, auth.market, {
          action: AUDIT_ACTIONS.storeUpdated,
          actorId: auth.userId,
          targetId: auth.userId,
          meta,
          metadata: { slug: input.slug, previousSlug: previous?.slug ?? null },
        });
      });
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new AppException('profile.errors.storeSlugTaken', HttpStatus.CONFLICT);
    }
    return this.mine(auth);
  }

  /** Logo veya kapak için süreli, imzalı yükleme adresi (profil fotoğrafıyla aynı kurallar). */
  async createImageUpload(
    auth: AuthUser,
    image: StoreImage,
    contentType: AvatarContentType,
    size: number,
  ) {
    await this.owned(auth);
    if (!(contentType in AVATAR_TYPES) || size <= 0 || size > MAX_IMAGE_BYTES) {
      throw this.invalidImage();
    }
    const key = `${this.prefix(auth)}${image}-${randomUUID()}.${AVATAR_TYPES[contentType]}`;
    return this.storage.createUpload(key, contentType, size);
  }

  /** Yüklenen görseli vitrine bağlar (`null`: kaldırır); öncekini siler. */
  async setImage(auth: AuthUser, image: StoreImage, key: string | null, meta: RequestMeta) {
    const store = await this.owned(auth);
    if (key !== null) {
      const prefix = `${this.prefix(auth)}${image}-`;
      if (!key.startsWith(prefix) || key.slice(prefix.length).includes('/')) {
        throw new AppException('profile.errors.avatarMissing', HttpStatus.UNPROCESSABLE_ENTITY);
      }
      const object = await this.storage.head(key);
      if (!object) {
        throw new AppException('profile.errors.avatarMissing', HttpStatus.UNPROCESSABLE_ENTITY);
      }
      if (!(object.contentType in AVATAR_TYPES) || object.size > MAX_IMAGE_BYTES) {
        throw this.invalidImage();
      }
    }
    const field = image === 'logo' ? 'logoKey' : 'coverKey';
    const db = this.databases.db(auth.market);
    await db.$transaction(async (tx) => {
      await tx.store.update({ where: { userId: auth.userId }, data: { [field]: key } });
      await this.audit.record(tx, auth.market, {
        action: AUDIT_ACTIONS.storeImageChanged,
        actorId: auth.userId,
        targetId: auth.userId,
        meta,
        metadata: { image, removed: key === null },
      });
    });
    const previous = store[field];
    if (previous && previous !== key) await this.storage.delete(previous);
    return this.mine(auth);
  }

  /**
   * Herkese açık mağaza (market bağlamdan). Etkin aboneliği olmayan, askıdaki veya silinmiş
   * satıcının mağazası "bulunamadı".
   */
  async publicStore(market: Market, slug: string, now = new Date()) {
    const db = this.databases.db(market);
    const { store, subscriptions } = await this.visible(market, slug, now);
    const config = getMarketConfig(market).stores;
    const plans = subscriptions.map((s) => s.plan).sort();
    const categories = [
      ...new Set(plans.flatMap((code) => findPlan(config, code)?.categories ?? [])),
    ];
    const [view, followers, listingCount, signals, seller] = await Promise.all([
      this.view(store),
      db.storeFollow.count({ where: { storeUserId: store.userId } }),
      db.listing.count({ where: { sellerId: store.userId, status: 'ACTIVE' } }),
      this.signals.forSellers(market, [store.userId]),
      db.user.findUnique({ where: { id: store.userId }, select: { awayUntil: true } }),
    ]);
    const signal = signals.get(store.userId);
    return {
      ...view,
      sellerId: encodeId(market, store.userId),
      plans,
      categories,
      since: store.createdAt.toISOString(),
      // Giydirme d1: takipçi ("takip ediyor muyum" kimlikli uçta; önbellekli yanıta girmez),
      // ilan sayısı, sinyaller ve kapak yoksa en yeni ürünlerden kolaj.
      followers,
      listingCount,
      rating: signal?.rating ?? null,
      reviewCount: signal?.reviewCount ?? 0,
      verified: signal?.verified ?? false,
      fast: signal?.fast ?? false,
      sales: signal?.sales ?? 0,
      level: signal?.level ?? null,
      collage: view.coverUrl ? [] : await this.collage(market, store.userId),
      // Tatildeki mağazanın dönüş anı (ADR-0136).
      awayUntil: isAway(seller?.awayUntil, now) ? seller!.awayUntil!.toISOString() : null,
    };
  }

  /**
   * Öne çıkan mağazalar (giydirme d1): etkin abonelikli, görünür mağazalar takipçi sayısına göre
   * (eşitlikte en eski mağaza önce). Mağazalar dünyasında ürünü olmayan (ör. yalnızca e-pin
   * satan) mağaza öne çıkmaz.
   */
  async featured(market: Market, size: number, now = new Date()) {
    const db = this.databases.db(market);
    const rows = await db.$queryRaw<(Store & { followers: number })[]>`
      SELECT s.*, (SELECT count(*)::int FROM "StoreFollow" f WHERE f."storeUserId" = s."userId")
        AS "followers"
      FROM "Store" s
      JOIN "User" u ON u."id" = s."userId"
      WHERE u."status" IN ('ACTIVE', 'RESTRICTED') AND EXISTS (
        SELECT 1 FROM "StoreSubscription" sub
        WHERE sub."userId" = s."userId" AND sub."cancelledAt" IS NULL AND sub."endsAt" > ${now}
      ) AND EXISTS (
        SELECT 1 FROM "Listing" l
        JOIN "Category" c ON c."id" = l."categoryId"
        JOIN "Category" root ON root."id"::text = split_part(c."path", '/', 2)
        WHERE l."sellerId" = s."userId" AND l."status" = 'ACTIVE'
          AND root."key" <> ALL(${[...STORES_EXCLUDED_ROOTS]})
      )
      ORDER BY "followers" DESC, s."createdAt", s."userId"
      LIMIT ${size}`;
    const signals = await this.signals.forSellers(
      market,
      rows.map((row) => row.userId),
    );
    return {
      items: await Promise.all(
        rows.map(async (row) => {
          const signal = signals.get(row.userId);
          return {
            slug: row.slug,
            name: row.name,
            city: row.city,
            logoUrl: await this.imageUrl(row.logoKey),
            followers: row.followers,
            rating: signal?.rating ?? null,
            reviewCount: signal?.reviewCount ?? 0,
            verified: signal?.verified ?? false,
            level: signal?.level ?? null,
          };
        }),
      ),
    };
  }

  /** Etkin abonelikli, görünür mağaza; değilse "bulunamadı". */
  async visible(market: Market, slug: string, now = new Date()) {
    if (!isValidSlug(slug)) throw notFound();
    const db = this.databases.db(market);
    const store = await db.store.findUnique({
      where: { slug },
      include: { user: { select: { status: true } } },
    });
    if (!store || !VISIBLE_STATUSES.includes(store.user.status)) throw notFound();
    const subscriptions = await db.storeSubscription.findMany({
      where: { userId: store.userId, cancelledAt: null, endsAt: { gt: now } },
      select: { plan: true },
    });
    if (subscriptions.length === 0) throw notFound();
    return { store, subscriptions };
  }

  /** Kapaksız mağazanın kolajı: en yeni etkin ilanların kapak fotoğrafları (en fazla 4). */
  private async collage(market: Market, sellerId: string): Promise<string[]> {
    const db = this.databases.db(market);
    const listings = await db.listing.findMany({
      where: { sellerId, status: 'ACTIVE' },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: COLLAGE_SIZE,
      select: { id: true },
    });
    if (listings.length === 0) return [];
    const photos = await db.listingPhoto.findMany({
      where: { listingId: { in: listings.map((l) => l.id) }, status: 'READY' },
      orderBy: [{ listingId: 'asc' }, { sortOrder: 'asc' }],
      select: { listingId: true, publicKey: true },
    });
    const covers = new Map<string, string>();
    for (const photo of photos) {
      if (photo.publicKey && !covers.has(photo.listingId)) {
        covers.set(photo.listingId, this.storage.publicUrl(variantKey(photo.publicKey, 800)));
      }
    }
    return listings.flatMap((l) => covers.get(l.id) ?? []);
  }

  /** Mağazanın logosu (süreli adres); yoksa null. */
  logoUrl(store: Pick<Store, 'logoKey'>): Promise<string | null> {
    return this.imageUrl(store.logoKey);
  }

  private async view(store: Store) {
    const [logoUrl, coverUrl] = await Promise.all([
      this.imageUrl(store.logoKey),
      this.imageUrl(store.coverKey),
    ]);
    return {
      slug: store.slug,
      name: store.name,
      about: store.about,
      city: store.city,
      logoUrl,
      coverUrl,
    };
  }

  private async assertBusiness(auth: AuthUser) {
    const business = await this.databases.db(auth.market).businessProfile.findUnique({
      where: { userId: auth.userId },
      select: { status: true },
    });
    if (business?.status !== 'APPROVED') {
      throw new AppException('profile.errors.storeBusinessRequired', HttpStatus.FORBIDDEN);
    }
  }

  private async owned(auth: AuthUser) {
    const store = await this.databases
      .db(auth.market)
      .store.findUnique({ where: { userId: auth.userId } });
    if (!store) throw new AppException('profile.errors.storeRequired', HttpStatus.CONFLICT);
    return store;
  }

  private imageUrl(key: string | null): Promise<string | null> {
    return key ? this.storage.createDownload(key, IMAGE_URL_TTL_SECONDS) : Promise.resolve(null);
  }

  private prefix(auth: AuthUser): string {
    return `stores/${auth.market.toLowerCase()}/${auth.userId}/`;
  }

  private invalidImage() {
    return new AppException('profile.errors.invalidAvatar', HttpStatus.BAD_REQUEST, {
      values: { megabytes: MAX_AVATAR_MEGABYTES },
    });
  }
}
