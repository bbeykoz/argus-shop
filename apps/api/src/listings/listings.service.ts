import { getMarketConfig, isDepositCategory, type ListingRules } from '@argus/config';
import { slugify } from '@argus/i18n';
import { decodeId, encodeId, type Currency, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser, actorOf } from '../auth/auth.types.js';
import { cartFulfillment } from '../cart/cartable.js';
import { CatalogService, UUID, type ListingType } from '../catalog/catalog.service.js';
import { AppException, type FieldIssue } from '../common/app.exception.js';
import { DeliveryStatsService } from '../digital/delivery-stats.service.js';
import { accountSaleBanned, digitalDeliveryOf } from '../digital/digital-codes.service.js';
import { hasActiveStore, stockableListing, stockView } from '../stores/store-stock.js';
import type { RequestMeta } from '../common/request-meta.js';
import { idsAfter, inIdOrder, matchingIds, TITLE_SCAN } from '../common/title-search.js';
import type { Prisma } from '../generated/prisma/client.js';
import { assertListingQuota } from './listing-quota.js';
import { sellsWhileAway } from '../holiday/holiday-rules.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { PlacesService } from '../places/places.service.js';
import { cardHighlights, NO_HIGHLIGHTS } from '../promotions/promotion-highlights.js';
import { StorageService } from '../storage/storage.service.js';
import { UsersService } from '../users/users.service.js';
import { VARIANT_AXES, variantsView } from '../variants/variant-rules.js';
import {
  COMPLETE_REQUIRED,
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  EDITABLE,
  NEIGHBORHOOD_MAX,
  PUBLIC_STATUSES,
  TITLE_MAX,
  TITLE_MIN,
  TRANSITIONS,
  deliveryIssues,
  depositIssues,
  expiry,
  normalizeLine,
  normalizeText,
  placeRequired,
  previousPrice,
  priceRequired,
  renewCheck,
  type DeliveryOption,
  type ListingStatus,
} from './listing-rules.js';
import { priceDrop, type PriceChange } from './price-drop.js';
import { RiskService } from '../risk/risk.service.js';
import type { RiskResult } from '../risk/risk-signals.js';
import { ListingModeration, type TextHit } from './listing-moderation.service.js';
import { minPhotos } from './listing-photos.service.js';
import { storyPhoto } from './image-processor.js';
import {
  ownPhotoView,
  photoFiles,
  photoView,
  variantKey,
  type PhotoRow,
} from './listing-photos.js';
import { colorKey, colorPhotos, listingCovers } from './listing-covers.js';
import { PhotoProcessor } from './photo-processor.service.js';
import {
  ownVideoView,
  publicVideoView,
  reviewVideoView,
  videoFiles,
} from '../listing-videos/listing-video.js';

type Tx = Prisma.TransactionClient;
type ListingRow = Prisma.ListingGetPayload<object>;

export interface ListingInput {
  readonly categoryId?: string | undefined;
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly originalLocale?: Locale | undefined;
  readonly attributes?: Readonly<Record<string, unknown>> | undefined;
  readonly priceMinor?: number | null | undefined;
  readonly negotiable?: boolean | undefined;
  readonly swap?: boolean | undefined;
  readonly delivery?: readonly DeliveryOption[] | undefined;
  readonly safePayment?: boolean | undefined;
  readonly parcelSize?: 'S' | 'M' | 'L' | undefined;
  readonly shippingPayer?: 'BUYER' | 'SELLER' | undefined;
  readonly depositMinor?: number | null | undefined;
  readonly placeId?: string | null | undefined;
  readonly neighborhood?: string | null | undefined;
}

export const PAGE_SIZE = 20;
/** İşlenmiş 1600 px WebP bundan çok küçüktür. */
const STORY_SOURCE_MAX_BYTES = 8 * 1024 * 1024;
/** Moderatörün seçtiği ret nedenleri (satıcıya çevirisiyle gösterilir). */
export const REJECT_CODES = [
  'PROHIBITED_ITEM',
  'CONTACT_INFO',
  'MISLEADING',
  'WRONG_CATEGORY',
  'DUPLICATE',
  'PHOTO_POLICY',
  'PRICE',
  'FRAUD',
  'OTHER',
] as const;
export type RejectCode = (typeof REJECT_CODES)[number];
const LIVE: readonly ListingStatus[] = ['ACTIVE', 'PASSIVE'];
/** Satıcısı bu durumlardaysa ilanları herkese görünür. */
const VISIBLE_SELLER: Prisma.UserWhereInput = { status: { in: ['ACTIVE', 'RESTRICTED'] } };
export const SIMILAR_COUNT = 8;
/** Benzer ilanların dolu bir satırı: aynı kategoride bundan azı varsa üst kategoriden tamamlanır. */
export const SIMILAR_ROW = 4;
/** Değişince elle incelemede yeniden onay gerektiren alanlar (serbest metinler dahil). */
const CONTENT_FIELDS = [
  'categoryId',
  'title',
  'description',
  'attributes',
  'placeId',
  'neighborhood',
] as const;

const notFound = () => new AppException('listing.errors.notFound', HttpStatus.NOT_FOUND);
const invalidTransition = () =>
  new AppException('listing.errors.invalidTransition', HttpStatus.CONFLICT);
const validation = (fields: readonly FieldIssue[]) =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, { fields });

/**
 * İlanlar (ADR-0012): taslak, yayınlama, inceleme, süre ve yenileme, fiyat geçmişi.
 * Durum geçişleri koşullu güncellemeyle yapılır (aynı anda iki işlem aynı ilanı bozamaz) ve
 * `ListingEvent` tablosuna yazılır.
 */
@Injectable()
export class ListingsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
    private readonly places: PlacesService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly processor: PhotoProcessor,
    private readonly moderation: ListingModeration,
    private readonly risk: RiskService,
    private readonly deliveries: DeliveryStatsService,
  ) {}

  private rules(market: Market) {
    return getMarketConfig(market).listing;
  }

  // --- Oluşturma ve düzenleme --------------------------------------------------------------

  async create(auth: AuthUser, locale: Locale, input: ListingInput & { categoryId: string }) {
    const market = auth.market;
    const db = this.databases.db(market);
    const drafts = await db.listing.count({ where: { sellerId: auth.userId, status: 'DRAFT' } });
    let { maxDrafts } = this.rules(market);
    // Toplu yükleyen mağazanın taslağı çoktur (ADR-0139): elle ilan vermesi engellenmez.
    if (drafts >= maxDrafts && (await hasActiveStore(db, auth.userId, new Date()))) {
      maxDrafts = Math.max(maxDrafts, getMarketConfig(market).stores.bulkUpload.maxDrafts);
    }
    if (drafts >= maxDrafts) {
      throw new AppException('listing.errors.tooManyDrafts', HttpStatus.CONFLICT, {
        values: { max: maxDrafts },
      });
    }
    await this.assertStoreCategory(market, auth.userId, input.categoryId);
    const data = await this.prepare(market, null, {
      originalLocale: locale,
      description: '',
      ...input,
    });
    const row = await db.$transaction(async (tx) => {
      const created = await tx.listing.create({
        data: {
          ...data,
          sellerId: auth.userId,
          currency: getMarketConfig(market).currency,
          status: 'DRAFT',
        } as Prisma.ListingUncheckedCreateInput,
      });
      await this.event(tx, created.id, null, 'DRAFT', actorOf(auth));
      return created;
    });
    return { id: row.id };
  }

  /** `extras`: seçeneklerin yeni fiyat farkları; ilanın fiyatıyla aynı işlemde yazılır (ADR-0152). */
  async update(
    auth: AuthUser,
    id: string,
    input: ListingInput,
    extras: ReadonlyMap<string, number> = new Map(),
  ) {
    const market = auth.market;
    const db = this.databases.db(market);
    const listing = await this.owned(auth, id);
    if (!EDITABLE.includes(listing.status)) throw invalidTransition();
    if (input.categoryId !== undefined && input.categoryId !== listing.categoryId) {
      await this.assertStoreCategory(market, auth.userId, input.categoryId);
    }
    const data = await this.prepare(market, listing, input);
    const content = CONTENT_FIELDS.some((field) => input[field] !== undefined);
    // Yayındaki, pasif veya incelemedeki ilanın değişen metni taranır (taslak yayında taranır).
    const scanned = content && COMPLETE_REQUIRED.includes(listing.status);
    const hits = scanned
      ? await this.moderation.scan(market, { ...listing, ...data } as ListingRow)
      : [];
    const manual = this.moderation.reviewMode(market) === 'manual';
    const priceChanged =
      listing.publishedAt !== null &&
      data.priceMinor !== undefined &&
      data.priceMinor !== null &&
      listing.priceMinor !== null &&
      data.priceMinor !== listing.priceMinor;

    const status = await db.$transaction(async (tx) => {
      const { count } = await tx.listing.updateMany({
        where: { id, status: listing.status, updatedAt: listing.updatedAt },
        data,
      });
      if (count === 0) throw invalidTransition();
      // Kapsamdan çıkan veya kategorisi değişen ürünün beden ve renkleri de kalkar (ADR-0138).
      if (listing.hasVariants && data.hasVariants === false) {
        await tx.listingVariant.deleteMany({ where: { listingId: id } });
      }
      for (const [variantId, extraMinor] of extras) {
        await tx.listingVariant.updateMany({
          where: { id: variantId, listingId: id },
          data: { extraMinor: BigInt(extraMinor) },
        });
      }
      const open = scanned ? await this.moderation.syncTextFlags(tx, id, hits) : 0;
      // Yayındaki ilanın içeriği değişince elle incelemede her zaman, otomatikte işaret varsa
      // yeniden onaya düşer. Fiyat değişikliği düşürmez.
      const toReview = content && LIVE.includes(listing.status) && (manual || open > 0);
      if (toReview) {
        await tx.listing.updateMany({ where: { id }, data: { status: 'PENDING_REVIEW' } });
        await this.event(tx, id, listing.status, 'PENDING_REVIEW', actorOf(auth));
      }
      if (priceChanged) {
        await tx.listingPriceChange.create({
          data: {
            listingId: id,
            oldPriceMinor: listing.priceMinor!,
            newPriceMinor: data.priceMinor as bigint,
          },
        });
      }
      return toReview ? 'PENDING_REVIEW' : listing.status;
    });
    return { status };
  }

  /**
   * Girdiyi normalleştirir ve ilanın durumuna göre doğrular: taslakta yalnızca girilenler,
   * yayındaki (veya incelemedeki) ilanda birleşmiş kaydın tamamı.
   */
  private async prepare(market: Market, current: ListingRow | null, input: ListingInput) {
    const data: Record<string, unknown> = {};
    const issues: FieldIssue[] = [];
    if (input.categoryId !== undefined) data.categoryId = input.categoryId;
    if (input.title !== undefined) {
      data.title = normalizeLine(input.title);
      const length = (data.title as string).length;
      if (length === 0) issues.push({ field: 'title', code: 'too_small' });
      if (length > TITLE_MAX) issues.push({ field: 'title', code: 'too_big' });
    }
    if (input.description !== undefined) {
      data.description = normalizeText(input.description);
      if ((data.description as string).length > DESCRIPTION_MAX) {
        issues.push({ field: 'description', code: 'too_big' });
      }
    }
    if (input.neighborhood !== undefined) {
      const value = input.neighborhood === null ? '' : normalizeLine(input.neighborhood);
      data.neighborhood = value === '' ? null : value;
      if (value.length > NEIGHBORHOOD_MAX) issues.push({ field: 'neighborhood', code: 'too_big' });
    }
    if (input.priceMinor !== undefined) {
      data.priceMinor = input.priceMinor === null ? null : BigInt(input.priceMinor);
      if (input.priceMinor !== null && input.priceMinor > this.rules(market).maxPriceMinor) {
        throw new AppException('listing.errors.priceTooHigh', HttpStatus.BAD_REQUEST, {
          fields: [{ field: 'priceMinor', code: 'too_big' }],
        });
      }
    }
    for (const key of [
      'originalLocale',
      'negotiable',
      'swap',
      'safePayment',
      'parcelSize',
      'shippingPayer',
    ] as const) {
      if (input[key] !== undefined) data[key] = input[key];
    }
    if (input.delivery !== undefined) data.delivery = [...new Set(input.delivery)];
    if (input.depositMinor !== undefined) {
      data.depositMinor = input.depositMinor === null ? null : BigInt(input.depositMinor);
    }
    if (input.placeId !== undefined) {
      if (input.placeId !== null && !(await this.places.find(market, input.placeId))) {
        throw new AppException('listing.errors.placeNotFound', HttpStatus.BAD_REQUEST, {
          fields: [{ field: 'placeId', code: 'invalid_value' }],
        });
      }
      data.placeId = input.placeId;
    }
    if (issues.length > 0) throw validation(issues);

    const merged = { ...current, ...data } as ListingRow;
    // Güvenli Öde kapanınca kapora da düşer (Faz 8h).
    if (merged.safePayment === false && (merged.depositMinor ?? null) !== null) {
      data.depositMinor = null;
    }
    const category = await this.catalog.listingCategory(market, 'tr', merged.categoryId);
    if (input.attributes !== undefined || input.categoryId !== undefined) {
      // Kategori değişip değer gelmezse eski kategorinin değerleri taşınmaz.
      const categoryChanged =
        input.categoryId !== undefined && input.categoryId !== current?.categoryId;
      const attributes =
        input.attributes ??
        (categoryChanged ? {} : (current?.attributes as Record<string, unknown> | undefined));
      const result = await this.catalog.validate(market, merged.categoryId, attributes ?? {}, {
        partial: !current || !COMPLETE_REQUIRED.includes(current.status),
      });
      if (!result.ok) throw validation(result.issues);
      data.attributes = result.values;
      // Stok kategorinin ürününe girilmişti (ADR-0101): kategori değişince yeniden girilir.
      if (categoryChanged && (current?.stock ?? null) !== null) {
        data.stock = null;
        data.hasVariants = false;
      }
    }
    // Stok kargolu ve güvenli ödemeli üründedir (ADR-0101): kapsamdan çıkan ürün yeniden tek olur.
    if (
      (current?.stock ?? null) !== null &&
      !merged.delivery.includes('DIGITAL') &&
      !stockableListing(merged, false)
    ) {
      data.stock = null;
      data.hasVariants = false;
    }
    // Yayınlanmış ilanın fiyatı değişir ama silinmez: silinip yeniden girilen fiyat geçmişe
    // yazılmaz ve sahte indirime yol açar.
    if (
      input.priceMinor === null &&
      current?.publishedAt &&
      current.priceMinor !== null &&
      priceRequired(category.listingType)
    ) {
      throw validation([{ field: 'priceMinor', code: 'invalid_type' }]);
    }
    if (current && COMPLETE_REQUIRED.includes(current.status)) {
      await this.assertComplete(
        market,
        { ...merged, ...data } as ListingRow,
        category.listingType,
        category.leaf,
      );
    }
    return data as Partial<Prisma.ListingUncheckedUpdateInput> & { priceMinor?: bigint | null };
  }

  /** Kozmetik, süpermarket ve iç giyimde yalnızca etkin mağaza ilan verir (ADR-0102). */
  private async assertStoreCategory(market: Market, sellerId: string, categoryId: string) {
    if (!(await this.catalog.isStoreOnly(market, categoryId))) return;
    if (await hasActiveStore(this.databases.db(market), sellerId, new Date())) return;
    throw new AppException('listing.errors.categoryStoreOnly', HttpStatus.CONFLICT, {
      fields: [{ field: 'categoryId', code: 'invalid_value' }],
    });
  }

  /** Yayına çıkabilmek için tam kayıt. */
  private async assertComplete(
    market: Market,
    listing: ListingRow,
    type: ListingType,
    leaf: boolean,
  ) {
    if (!leaf) {
      throw new AppException('listing.errors.categoryNotLeaf', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'categoryId', code: 'invalid_value' }],
      });
    }
    const issues: FieldIssue[] = [];
    if (listing.title.length < TITLE_MIN) issues.push({ field: 'title', code: 'too_small' });
    if (listing.description.length < DESCRIPTION_MIN) {
      issues.push({ field: 'description', code: 'too_small' });
    }
    const attributes = await this.catalog.validate(market, listing.categoryId, listing.attributes);
    if (!attributes.ok) issues.push(...attributes.issues);
    // Hesap satışı yasak oyun (market ayarı, ADR-0040): ilan yayına çıkamaz.
    const categoryKeys = await this.catalog.categoryKeys(market, listing.categoryId);
    if (accountSaleBanned(getMarketConfig(market).digital, listing.attributes, categoryKeys)) {
      throw new AppException('digital.errors.gameBanned', HttpStatus.UNPROCESSABLE_ENTITY, {
        fields: [{ field: 'attributes.game', code: 'invalid_value' }],
      });
    }
    issues.push(...deliveryIssues(type, listing.delivery, listing.safePayment));
    issues.push(
      ...depositIssues(getMarketConfig(market).deposit, {
        categoryKeys,
        priceMinor: listing.priceMinor,
        currency: listing.currency,
        safePayment: listing.safePayment,
        depositMinor: listing.depositMinor ?? null,
      }),
    );
    if (priceRequired(type) && (listing.priceMinor === null || listing.priceMinor <= 0n)) {
      issues.push({ field: 'priceMinor', code: 'invalid_type' });
    }
    if (placeRequired(type)) {
      const place = listing.placeId ? await this.places.find(market, listing.placeId) : undefined;
      // İl / област yeterli değil: en az ilçe / община.
      if (!place || place.level < 2) issues.push({ field: 'placeId', code: 'invalid_type' });
    }
    const min = minPhotos(market, type);
    if (min > 0) {
      // Yalnızca işlenmiş fotoğraflar sayılır (işlenmekte olan henüz gösterilemez).
      const ready = await this.databases
        .db(market)
        .listingPhoto.count({ where: { listingId: listing.id, status: 'READY' } });
      if (ready < min) issues.push({ field: 'photos', code: 'too_small' });
    }
    if (issues.length > 0) throw validation(issues);
  }

  // --- Durum geçişleri ---------------------------------------------------------------------

  async transition(
    auth: AuthUser,
    id: string,
    action: 'publish' | 'deactivate' | 'activate' | 'sold' | 'renew',
    meta?: RequestMeta,
  ): Promise<{ status: ListingStatus }> {
    const market = auth.market;
    const listing = await this.owned(auth, id);
    if (!(TRANSITIONS[action] as readonly ListingStatus[]).includes(listing.status)) {
      throw invalidTransition();
    }
    // Mağazası biten satıcının ilanı süresi dolana kadar kalır ama yeniden açılmaz (ADR-0102).
    if (action === 'publish' || action === 'activate' || action === 'renew') {
      await this.assertStoreCategory(market, listing.sellerId, listing.categoryId);
    }
    const now = new Date();
    const rules = this.rules(market);
    if (action === 'publish') {
      const category = await this.catalog.listingCategory(market, 'tr', listing.categoryId);
      await this.assertComplete(market, listing, category.listingType, category.leaf);
      const hits = await this.moderation.scan(market, listing);
      // Dolandırıcılık skoru (ADR-0047): eşiği aşan ilan moderatöre düşer.
      const risk = meta
        ? await this.risk.assessListing(
            market,
            { id: listing.id, sellerId: listing.sellerId, priceMinor: listing.priceMinor },
            meta,
            now,
          )
        : null;
      return { status: await this.publish(market, listing, hits, actorOf(auth), now, risk) };
    }
    let to: ListingStatus;
    const data: Prisma.ListingUncheckedUpdateManyInput = {};
    switch (action) {
      case 'deactivate':
        to = 'PASSIVE';
        break;
      case 'activate':
        if (!listing.expiresAt || listing.expiresAt <= now) throw invalidTransition();
        to = 'ACTIVE';
        break;
      case 'sold':
        to = 'SOLD';
        data.soldAt = now;
        break;
      case 'renew': {
        const check = renewCheck(listing.status, listing.expiresAt, rules, now);
        if (!check.ok) {
          throw new AppException(`listing.errors.${check.key}`, HttpStatus.CONFLICT, {
            values: { days: check.days },
          });
        }
        to = 'ACTIVE';
        Object.assign(data, this.activation(listing, rules, now, true), {
          renewCount: { increment: 1 },
        });
        break;
      }
    }
    // Yeniden etkinleştirme ve yenileme kotaya tabidir (ADR-0057).
    const quota =
      action === 'activate' || action === 'renew'
        ? (tx: Tx) => assertListingQuota(tx, market, listing, now)
        : undefined;
    await this.move(market, listing, to, data, actorOf(auth), undefined, quota);
    return { status: to };
  }

  /**
   * Yayınlama (ADR-0014). Otomatik modda temiz ilan doğrudan yayına çıkar; işaretli ilan
   * (metin veya fotoğraf) ve reddedilip yeniden gönderilen ilan moderatöre düşer. Elle modda
   * her yayın moderatöre düşer.
   */
  private async publish(
    market: Market,
    listing: ListingRow,
    hits: readonly TextHit[],
    actorId: string,
    now: Date,
    risk: RiskResult | null = null,
  ): Promise<ListingStatus> {
    const auto = this.moderation.reviewMode(market) === 'auto';
    return this.databases.db(market).$transaction(async (tx) => {
      await assertListingQuota(tx, market, listing, now);
      let open = await this.moderation.syncTextFlags(tx, listing.id, hits);
      if (risk) {
        await this.risk.record(tx, { listingId: listing.id }, actorId, risk);
        open = await this.moderation.syncFraudFlag(tx, listing.id, risk);
      }
      const to: ListingStatus =
        auto && open === 0 && listing.status !== 'REJECTED' ? 'ACTIVE' : 'PENDING_REVIEW';
      const { count } = await tx.listing.updateMany({
        where: { id: listing.id, status: listing.status },
        data: {
          status: to,
          rejectCode: null,
          rejectReason: null,
          ...(to === 'ACTIVE' ? this.activation(listing, this.rules(market), now, true) : {}),
        },
      });
      if (count === 0) throw invalidTransition();
      await this.event(tx, listing.id, listing.status, to, actorId);
      return to;
    });
  }

  /**
   * Yayına çıkış: ilk yayın tarihi ve bitiş. `fresh` (yayınlama, yenileme) süreyi baştan
   * başlatır; onayda (düzenlenen ilan) süresi geçmemişse mevcut bitiş korunur.
   */
  private activation(listing: ListingRow, rules: ListingRules, now: Date, fresh: boolean) {
    return {
      publishedAt: listing.publishedAt ?? now,
      expiresAt:
        fresh || !listing.expiresAt || listing.expiresAt <= now
          ? expiry(rules, now)
          : listing.expiresAt,
    };
  }

  private async move(
    market: Market,
    listing: ListingRow,
    to: ListingStatus,
    data: Prisma.ListingUncheckedUpdateManyInput,
    actorId: string | null,
    reason?: string,
    after?: (tx: Tx) => Promise<void>,
  ) {
    await this.databases.db(market).$transaction(async (tx) => {
      const { count } = await tx.listing.updateMany({
        where: { id: listing.id, status: listing.status },
        data: { ...data, status: to },
      });
      if (count === 0) throw invalidTransition();
      await this.event(tx, listing.id, listing.status, to, actorId, reason);
      await after?.(tx);
    });
  }

  /** Yalnızca taslak silinir; diğerleri kayıt olarak kalır (moderasyon ve uyuşmazlık kanıtı). */
  async remove(auth: AuthUser, id: string) {
    const listing = await this.owned(auth, id);
    if (listing.status !== 'DRAFT') throw invalidTransition();
    const db = this.databases.db(auth.market);
    const photos = (await db.listingPhoto.findMany({ where: { listingId: id } })) as PhotoRow[];
    const video = await this.video(auth.market, id);
    const count = await db.$transaction(async (tx) => {
      const deleted = await tx.listing.deleteMany({ where: { id, status: 'DRAFT' } });
      // Taslağa yüklenmiş dijital kodlar (taslak hiç satılmadı).
      if (deleted.count > 0) await tx.digitalCode.deleteMany({ where: { listingId: id } });
      return deleted.count;
    });
    if (count === 0) throw invalidTransition();
    await this.processor.removeFiles([
      ...photos.flatMap(photoFiles),
      ...(video ? videoFiles(auth.market, video) : []),
    ]);
  }

  // --- Moderasyon (MODERATOR) ---------------------------------------------------------------

  async approve(market: Market, id: string, actor: AuthUser, meta: RequestMeta) {
    const listing = await this.byId(market, id);
    if (!(TRANSITIONS.approve as readonly ListingStatus[]).includes(listing.status)) {
      throw invalidTransition();
    }
    // İncelemedeyken mağazası biten satıcının ilanı onayla da yayına çıkmaz (ADR-0102).
    await this.assertStoreCategory(market, listing.sellerId, listing.categoryId);
    // Moderatör fotoğraf kaldırdıysa ilan yayın koşulunun altında kalmış olabilir.
    const category = await this.catalog.listingCategory(market, 'tr', listing.categoryId);
    const min = minPhotos(market, category.listingType);
    const ready = await this.databases
      .db(market)
      .listingPhoto.count({ where: { listingId: id, status: 'READY' } });
    if (ready < min) {
      throw new AppException('listing.errors.photosBelowMinimum', HttpStatus.CONFLICT);
    }
    const now = new Date();
    await this.move(
      market,
      listing,
      'ACTIVE',
      this.activation(listing, this.rules(market), now, false),
      actor.userId,
      undefined,
      async (tx) => {
        await this.moderation.resolveAll(tx, id, 'APPROVED', actor.userId);
        await this.staffAudit(tx, market, AUDIT_ACTIONS.listingApproved, actor, meta, id);
      },
    );
  }

  /** Ret: hazır neden ve not (OTHER nedeninde not zorunlu). */
  async reject(
    market: Market,
    id: string,
    input: { readonly code: RejectCode; readonly note?: string | undefined },
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const note = normalizeLine(input.note ?? '');
    if (input.code === 'OTHER' && note.length === 0) {
      throw new AppException('listing.errors.rejectNoteRequired', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'note', code: 'too_small' }],
      });
    }
    const listing = await this.byId(market, id);
    if (!(TRANSITIONS.reject as readonly ListingStatus[]).includes(listing.status)) {
      throw invalidTransition();
    }
    const reason = (note ? `${input.code}: ${note}` : input.code).slice(0, 500);
    await this.move(
      market,
      listing,
      'REJECTED',
      { rejectCode: input.code, rejectReason: note || null },
      actor.userId,
      reason,
      async (tx) => {
        await this.moderation.resolveAll(tx, id, 'REJECTED', actor.userId);
        // Reddedilen ilanın açık şikâyetleri işlem görmüş sayılır.
        await tx.listingReport.updateMany({
          where: { listingId: id, status: 'OPEN' },
          data: { status: 'ACTIONED', handledById: actor.userId, handledAt: new Date() },
        });
        await this.staffAudit(tx, market, AUDIT_ACTIONS.listingRejected, actor, meta, id, {
          code: input.code,
        });
      },
    );
  }

  /** İnceleme kuyruğu: işaretli ilanlar önce, sonra en eski bekleyen. */
  async reviewQueue(
    market: Market,
    filter: { readonly cursor?: string | undefined; readonly flagged?: boolean | undefined } = {},
  ) {
    const db = this.databases.db(market);
    const rows = await db.listing.findMany({
      where: {
        status: 'PENDING_REVIEW',
        ...(filter.flagged === true ? { openFlags: { gt: 0 } } : {}),
        ...(filter.flagged === false ? { openFlags: 0 } : {}),
      },
      orderBy: [{ openFlags: 'desc' }, { updatedAt: 'asc' }, { id: 'asc' }],
      take: PAGE_SIZE + 1,
      ...(filter.cursor && UUID.test(filter.cursor)
        ? { cursor: { id: filter.cursor }, skip: 1 }
        : {}),
    });
    const page = await this.page(market, getMarketConfig(market).defaultLocale, rows);
    const flags = await db.listingFlag.findMany({
      where: { listingId: { in: page.items.map((i) => i.id) }, resolvedAt: null },
      select: { listingId: true, source: true, code: true },
    });
    return {
      ...page,
      items: page.items.map((item, index) => ({
        ...item,
        sellerId: rows[index]!.sellerId,
        openFlags: rows[index]!.openFlags,
        flags: [
          ...new Map(
            flags
              .filter((f) => f.listingId === item.id)
              .map((f) => [`${f.source}|${f.code}`, { source: f.source, code: f.code }]),
          ).values(),
        ],
      })),
    };
  }

  /** Moderatörün ilan görünümü: bütün fotoğraflar, işaretler ve durum geçmişi. */
  async moderationView(market: Market, id: string) {
    const listing = await this.byId(market, id);
    const db = this.databases.db(market);
    const [view, photos, video, flags, events] = await Promise.all([
      this.view(market, getMarketConfig(market).defaultLocale, listing),
      this.photos(market, id, false),
      this.video(market, id),
      db.listingFlag.findMany({
        where: { listingId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
      db.listingEvent.findMany({
        where: { listingId: id },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 50,
      }),
    ]);
    return {
      ...view,
      photos: photos.map((p) => ownPhotoView(this.storage, p)),
      video: await reviewVideoView(this.storage, market, video),
      sellerId: listing.sellerId,
      openFlags: listing.openFlags,
      rejectCode: listing.rejectCode,
      rejectReason: listing.rejectReason,
      flags: flags.map((f) => ({
        id: f.id,
        source: f.source,
        code: f.code,
        field: f.field,
        photoId: f.photoId,
        ruleId: f.ruleId,
        relatedListingId: f.relatedListingId,
        excerpt: f.excerpt,
        resolution: f.resolution,
        resolvedAt: f.resolvedAt?.toISOString() ?? null,
        createdAt: f.createdAt.toISOString(),
      })),
      events: events.map((e) => ({
        fromStatus: e.fromStatus,
        toStatus: e.toStatus,
        actorId: e.actorId,
        reason: e.reason,
        createdAt: e.createdAt.toISOString(),
      })),
    };
  }

  // --- Okuma --------------------------------------------------------------------------------

  async mine(auth: AuthUser, locale: Locale, status?: ListingStatus, cursor?: string, q?: string) {
    const rows = await this.mineRows(
      auth,
      { sellerId: auth.userId, ...(status ? { status } : {}) },
      cursor && UUID.test(cursor) ? cursor : undefined,
      q,
    );
    const page = await this.page(auth.market, locale, rows);
    // Favorilere özel fiyat bağlantısı için (ADR-0130): kaç kişi favoriledi, kim olduğu değil.
    const favorites = await this.databases.db(auth.market).favorite.groupBy({
      by: ['listingId'],
      where: { listingId: { in: page.items.map((item) => item.id) } },
      _count: { _all: true },
    });
    const counts = new Map(favorites.map((row) => [row.listingId, row._count._all]));
    return {
      ...page,
      items: page.items.map((item) => ({ ...item, favorites: counts.get(item.id) ?? 0 })),
    };
  }

  /** Sayfanın ilanları (bir fazlasıyla); metin verilirse başlıkta ve ilan numarasında aranır. */
  private async mineRows(
    auth: AuthUser,
    where: { readonly sellerId: string; readonly status?: ListingStatus },
    cursor: string | undefined,
    q: string | undefined,
  ): Promise<ListingRow[]> {
    const db = this.databases.db(auth.market);
    const orderBy = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];
    if (!q) {
      return db.listing.findMany({
        where,
        orderBy,
        take: PAGE_SIZE + 1,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
    }
    const all = await db.listing.findMany({
      where,
      orderBy,
      take: TITLE_SCAN,
      select: { id: true, title: true, number: true },
    });
    const ids = idsAfter(matchingIds(all, q), cursor, PAGE_SIZE + 1);
    return inIdOrder(await db.listing.findMany({ where: { id: { in: ids } } }), ids);
  }

  /** Durumlara göre ilan sayıları (İlanlarım sekmeleri). */
  async counts(auth: AuthUser): Promise<Partial<Record<ListingStatus, number>>> {
    const rows = await this.databases.db(auth.market).listing.groupBy({
      by: ['status'],
      where: { sellerId: auth.userId },
      _count: { _all: true },
    });
    return Object.fromEntries(rows.map((row) => [row.status, row._count._all]));
  }

  private async page(market: Market, locale: Locale, rows: ListingRow[]) {
    const items = rows.slice(0, PAGE_SIZE);
    const categoryIds = [...new Set(items.map((r) => r.categoryId))];
    const [stocks, names, covers, types] = await Promise.all([
      this.storeStock(market, items),
      this.catalog.categoryNames(market, locale, categoryIds),
      listingCovers(
        this.databases.db(market),
        this.storage,
        items.map((r) => r.id),
      ),
      this.databases.db(market).category.findMany({
        where: { id: { in: categoryIds } },
        select: { id: true, key: true, listingType: true },
      }),
    ]);
    const listingTypes = new Map(types.map((c) => [c.id, c.listingType as string]));
    const keys = new Map(types.map((c) => [c.id, c.key]));
    return {
      items: items.map((r) => ({
        id: r.id,
        title: r.title,
        status: r.status,
        price: this.price(r.priceMinor, r.currency),
        category: {
          id: r.categoryId,
          key: keys.get(r.categoryId) ?? '',
          name: names.get(r.categoryId) ?? null,
        },
        cover: covers.get(r.id) ?? null,
        publishedAt: r.publishedAt?.toISOString() ?? null,
        expiresAt: r.expiresAt?.toISOString() ?? null,
        updatedAt: r.updatedAt.toISOString(),
        rejectCode: r.rejectCode,
        rejectReason: r.rejectReason,
        digital: this.digitalSummary(listingTypes.get(r.categoryId), r),
        storeStock: stocks.get(r.id) ?? null,
      })),
      nextCursor: rows.length > PAGE_SIZE ? (items.at(-1)?.id ?? null) : null,
    };
  }

  /**
   * Dijital ilanın teslim türü (İlanlarım'daki kod ve stok yönetimi bağlantısı için, Faz 6g).
   * Elle teslimde satıcının girdiği stok; kodlu ilanda stok kodlardan sayılır (ayrı uç nokta).
   */
  private digitalSummary(listingType: string | undefined, row: ListingRow) {
    const delivery = digitalDeliveryOf(listingType ?? '', row.attributes);
    if (!delivery) return null;
    return { delivery, stock: delivery === 'MANUAL' ? row.stock : null };
  }

  /**
   * Satıcının stok girebildiği mağaza ürünleri ve kalan adetleri (`count: null` henüz girilmedi).
   * Mağazası biten satıcı yalnızca stoğu olan ürünlerini görür (azaltabilsin). Satırların hepsi
   * aynı satıcınındır.
   */
  private async storeStock(
    market: Market,
    rows: readonly ListingRow[],
  ): Promise<ReadonlyMap<string, { readonly count: number | null }>> {
    const result = new Map<string, { readonly count: number | null }>();
    const seller = rows[0]?.sellerId;
    if (!seller) return result;
    const active = await hasActiveStore(this.databases.db(market), seller, new Date());
    const { deposit } = getMarketConfig(market);
    for (const row of rows) {
      if (!active && row.stock === null) continue;
      const keys = await this.catalog.categoryKeys(market, row.categoryId);
      if (stockableListing(row, isDepositCategory(deposit, keys))) {
        result.set(row.id, { count: row.stock });
      }
    }
    return result;
  }

  private async photos(market: Market, listingId: string, readyOnly: boolean) {
    return (await this.databases.db(market).listingPhoto.findMany({
      where: { listingId, ...(readyOnly ? { status: 'READY' } : {}) },
      orderBy: { sortOrder: 'asc' },
    })) as PhotoRow[];
  }

  private video(market: Market, listingId: string) {
    return this.databases.db(market).listingVideo.findUnique({ where: { listingId } });
  }

  // --- Herkese açık listeler -----------------------------------------------------------------

  /**
   * İlan sayfasındaki benzer ilanlar: aynı kategoride yayındaki en yeni ilanlar. Bir satırı
   * doldurmazsa üst kategorininkilerle (gerekirse köke kadar) satır tamamlanır.
   */
  async similar(market: Market, locale: Locale, id: string) {
    const listing = await this.byId(market, id);
    if (!PUBLIC_STATUSES.includes(listing.status)) throw notFound();
    const rows: ListingRow[] = [];
    let searched: readonly string[] = [];
    for (const branch of await this.catalog.branches(market, listing.categoryId)) {
      // Bir alt düzeyde bakılan kategoriler atlanır.
      const added = branch.filter((category) => !searched.includes(category));
      searched = branch;
      if (added.length === 0) continue;
      rows.push(
        ...(await this.databases.db(market).listing.findMany({
          where: {
            status: 'ACTIVE',
            categoryId: { in: added },
            id: { not: listing.id },
            seller: VISIBLE_SELLER,
          },
          orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
          take: (rows.length === 0 ? SIMILAR_COUNT : SIMILAR_ROW) - rows.length,
        })),
      );
      if (rows.length >= SIMILAR_ROW) break;
    }
    return this.cards(market, locale, rows);
  }

  /**
   * Satıcının yayındaki ilanları (profil sayfası). Kimlik genel profil kimliğidir ve marketi
   * taşır: profil sayfası gibi diğer marketin satıcısı da görüntülenebilir.
   */
  async bySeller(locale: Locale, publicId: string, cursor?: string) {
    const decoded = decodeId(publicId);
    if (!decoded) throw notFound();
    const { market, uuid } = decoded;
    const rows = await this.databases.db(market).listing.findMany({
      where: { sellerId: uuid, status: 'ACTIVE', seller: VISIBLE_SELLER },
      orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
      take: PAGE_SIZE + 1,
      ...(cursor && UUID.test(cursor) ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const items = await this.cards(market, locale, rows.slice(0, PAGE_SIZE));
    return {
      items,
      nextCursor: rows.length > PAGE_SIZE ? (items.at(-1)?.id ?? null) : null,
    };
  }

  /** Vitrin kartı: liste, favoriler ve benzer ilanlarda ortak. */
  async cards(market: Market, locale: Locale, rows: readonly ListingRow[]) {
    const ids = rows.map((r) => r.id);
    const [covers, highlights, videos] = await Promise.all([
      listingCovers(this.databases.db(market), this.storage, ids),
      cardHighlights(this.databases.db(market), ids),
      this.databases.db(market).listingVideo.findMany({
        where: { listingId: { in: ids }, status: 'READY' },
        select: { listingId: true },
      }),
    ]);
    const withVideo = new Set(videos.map((v) => v.listingId));
    return Promise.all(
      rows.map(async (r) => ({
        id: r.id,
        slug: slugify(r.title),
        title: r.title,
        status: r.status,
        price: this.price(r.priceMinor, r.currency),
        cover: covers.get(r.id) ?? null,
        place: r.placeId ? await this.places.shortName(market, locale, r.placeId) : [],
        safePayment: r.safePayment,
        publishedAt: r.publishedAt?.toISOString() ?? null,
        highlights: highlights.get(r.id) ?? NO_HIGHLIGHTS,
        hasVideo: withVideo.has(r.id),
      })),
    );
  }

  /** Herkese açık ilan sayfası: yalnızca yayında veya satılmış, satıcısı etkin. */
  async publicView(market: Market, locale: Locale, id: string) {
    return this.view(market, locale, await this.visible(market, id));
  }

  /** Hikâye kartının fotoğrafı (ADR-0150): ilk fotoğraf, JPEG. Fotoğrafsız ilanda 404. */
  async storyPhoto(market: Market, id: string): Promise<Buffer> {
    const listing = await this.visible(market, id);
    const photo = await this.databases.db(market).listingPhoto.findFirst({
      where: { listingId: listing.id, status: 'READY', publicKey: { not: null } },
      orderBy: { sortOrder: 'asc' },
      select: { publicKey: true },
    });
    if (!photo?.publicKey) throw notFound();
    return storyPhoto(
      await this.storage.get(variantKey(photo.publicKey, 1600), STORY_SOURCE_MAX_BYTES),
    );
  }

  /** Herkesin görebildiği ilan; değilse 404. */
  private async visible(market: Market, id: string): Promise<ListingRow> {
    const listing = await this.byId(market, id);
    if (!PUBLIC_STATUSES.includes(listing.status)) throw notFound();
    const seller = await this.databases
      .db(market)
      .user.findUnique({ where: { id: listing.sellerId }, select: { status: true } });
    if (seller?.status !== 'ACTIVE' && seller?.status !== 'RESTRICTED') throw notFound();
    return listing;
  }

  /**
   * Camdaki afişin karekodu okutuldu (ADR-0143): ilan numarasını adrese çevirir ve sayar. Ham SQL:
   * okutma ilanı "güncellenmiş" yapmaz.
   */
  async posterScan(market: Market, number: number) {
    const db = this.databases.db(market);
    const listing = await db.listing.findUnique({
      where: { number },
      select: { id: true, title: true, status: true },
    });
    if (!listing || !PUBLIC_STATUSES.includes(listing.status)) throw notFound();
    await db.$executeRaw`
      UPDATE "Listing" SET "posterScans" = "posterScans" + 1 WHERE "id" = ${listing.id}::uuid`;
    return { id: listing.id, slug: slugify(listing.title) };
  }

  /** Sahibinin görünümü: her durumda; düzenleme formu için ham değerlerle. */
  async ownView(auth: AuthUser, locale: Locale, id: string) {
    const listing = await this.owned(auth, id);
    const [view, photos, video] = await Promise.all([
      this.view(auth.market, locale, listing),
      this.photos(auth.market, listing.id, false),
      this.video(auth.market, listing.id),
    ]);
    return {
      ...view,
      // Sahibi işlenmekte olan ve işlenemeyen fotoğrafları da görür.
      photos: photos.map((p) => ownPhotoView(this.storage, p)),
      video: await ownVideoView(this.storage, auth.market, video),
      values: listing.attributes,
      priceMinor: listing.priceMinor === null ? null : Number(listing.priceMinor),
      depositMinor: listing.depositMinor === null ? null : Number(listing.depositMinor),
      placeId: listing.placeId,
      renewCount: listing.renewCount,
      posterScans: listing.posterScans,
      rejectCode: listing.rejectCode,
      rejectReason: listing.rejectReason,
      digital: this.digitalSummary(view.category.listingType, listing),
      storeStock: (await this.storeStock(auth.market, [listing])).get(listing.id) ?? null,
    };
  }

  private async view(market: Market, locale: Locale, listing: ListingRow) {
    const db = this.databases.db(market);
    const [
      category,
      attributes,
      changes,
      seller,
      location,
      photos,
      video,
      favoriteCount,
      variants,
    ] = await Promise.all([
      this.catalog.listingCategory(market, locale, listing.categoryId),
      this.catalog.displayAttributes(
        market,
        locale,
        listing.categoryId,
        listing.attributes as Record<string, unknown>,
      ),
      db.listingPriceChange.findMany({
        where: { listingId: listing.id },
        orderBy: { createdAt: 'asc' },
      }),
      this.users.publicProfile(encodeId(market, listing.sellerId)),
      this.location(market, locale, listing),
      this.photos(market, listing.id, true),
      this.video(market, listing.id),
      db.favorite.count({ where: { listingId: listing.id } }),
      this.variants(market, locale, listing),
    ]);
    // Mağaza ürününde kartla aynı kural: şişirilmiş fiyattan "indirim" gösterilmez (ADR-0101).
    const now = new Date();
    const previous = seller.store
      ? await this.storePriceDrop(market, listing, changes, now)
      : previousPrice(changes, this.rules(market), now);
    const depositCategory = isDepositCategory(
      getMarketConfig(market).deposit,
      category.path.map((node) => node.key),
    );
    return {
      id: listing.id,
      /** Alıcının gördüğü ilan numarası (ADR-0140); aramaya yazılınca ilanı bulur. */
      number: listing.number,
      slug: slugify(listing.title),
      status: listing.status,
      title: listing.title,
      description: listing.description,
      originalLocale: listing.originalLocale,
      category: { id: category.id, listingType: category.listingType, path: category.path },
      // Seçenekli üründe beden ve renk alıcının seçimidir: ilanın özelliği gibi gösterilmez.
      attributes: attributes.filter((a) => !variants?.axes.some((axis) => axis.key === a.key)),
      photos: photos.map((p) => photoView(this.storage, p)),
      /** Onaylanmış ilan videosu (rakip 3b); yoksa null. */
      video: publicVideoView(this.storage, market, video),
      price: this.price(listing.priceMinor, listing.currency),
      /** Fiyat geçmişi (giydirme b2): ilk fiyat ve her değişiklik; değişiklik yoksa boş. */
      priceHistory: priceHistory(changes, listing.publishedAt ?? listing.createdAt),
      /** Favoriye ekleyen kullanıcı sayısı (ürün sayfası, giydirme c). */
      favoriteCount,
      previousPrice:
        previous === null ? null : { amountMinor: previous, currency: listing.currency },
      negotiable: listing.negotiable,
      swap: listing.swap,
      delivery: listing.delivery,
      safePayment: listing.safePayment,
      /** Mağaza ürünü sepete eklenebilir (giydirme d2, ADR-0100). */
      cartable:
        seller.store !== null &&
        cartFulfillment(listing, category.listingType, depositCategory) !== null,
      /** Mağaza ürününün stoğu (giydirme d3, ADR-0101); tek üründe ve dijitalde null. */
      stock:
        listing.stock === null || listing.delivery.includes('DIGITAL')
          ? null
          : stockView(listing.stock, getMarketConfig(market).stores.stock),
      /** Beden ve renk seçenekleri (ADR-0138); seçeneksiz üründe null. */
      variants,
      deliveryTime: await this.deliveryTime(market, listing, category.listingType),
      /** Satıcı tatilde: bu ana kadar satın alınamaz (ADR-0136). Anında teslimli kodda null. */
      awayUntil: sellsWhileAway(category.listingType, listing.attributes) ? null : seller.awayUntil,
      /** Dijital ilanda satılabilir adet (giydirme e3); hesapta ve diğer ilanda null. */
      digitalStock: await this.digitalStock(market, listing, category.listingType),
      parcelSize: listing.parcelSize,
      shippingPayer: listing.shippingPayer,
      /** Kapora (Faz 8h): varsa "Güvenli Öde" yerine "Kapora öde" gösterilir. */
      deposit: listing.safePayment
        ? this.price(listing.depositMinor ?? null, listing.currency)
        : null,
      location,
      seller,
      publishedAt: listing.publishedAt?.toISOString() ?? null,
      updatedAt: listing.updatedAt.toISOString(),
      expiresAt: listing.expiresAt?.toISOString() ?? null,
    };
  }

  /** Ürünün beden ve renk seçicisi (ADR-0138); seçeneksiz ilanda null. */
  private async variants(market: Market, locale: Locale, listing: ListingRow) {
    if (!listing.hasVariants) return null;
    const db = this.databases.db(market);
    const [rows, axes, photos] = await Promise.all([
      db.listingVariant.findMany({
        where: { listingId: listing.id },
        orderBy: { sortOrder: 'asc' },
      }),
      this.catalog.selectAttributes(market, locale, listing.categoryId, VARIANT_AXES),
      colorPhotos(db, this.storage, [listing.id]),
    ]);
    return variantsView(
      rows,
      axes,
      getMarketConfig(market).stores.stock,
      listing.priceMinor === null
        ? null
        : { amountMinor: listing.priceMinor, currency: listing.currency as Currency },
      new Map(
        rows.flatMap(({ color }) => {
          const photo = photos.get(colorKey(listing.id, color));
          return photo ? [[color, photo] as const] : [];
        }),
      ),
    );
  }

  /** Dijital ilanın gerçek siparişlerden teslim süresi (giydirme e2); diğer ilanda null. */
  private async deliveryTime(market: Market, listing: ListingRow, listingType: string) {
    const delivery = digitalDeliveryOf(listingType, listing.attributes);
    if (!delivery) return null;
    const { id, sellerId, categoryId } = listing;
    const times = await this.deliveries.forListings(market, [
      { id, sellerId, categoryId, delivery },
    ]);
    return times.get(id) ?? null;
  }

  /** Ödemedeki kuralla aynı: kodlu ilanda satıştaki kodlar, elle teslimde satıcının stoğu. */
  private async digitalStock(market: Market, listing: ListingRow, listingType: string) {
    const delivery = digitalDeliveryOf(listingType, listing.attributes);
    if (delivery === 'MANUAL') return listing.stock ?? 0;
    if (delivery !== 'INSTANT') return null;
    return this.databases
      .db(market)
      .digitalCode.count({ where: { listingId: listing.id, status: 'AVAILABLE' } });
  }

  /** Mağaza ürününün gerçek fiyat düşüşü (ADR-0101): yayın geçmişiyle birlikte. */
  private async storePriceDrop(
    market: Market,
    listing: ListingRow,
    changes: readonly PriceChange[],
    now: Date,
  ): Promise<number | null> {
    if (changes.length === 0) return null;
    const events = await this.databases.db(market).listingEvent.findMany({
      where: { listingId: listing.id },
      orderBy: { createdAt: 'asc' },
      select: { toStatus: true, createdAt: true },
    });
    const rules = getMarketConfig(market).stores.priceDrop;
    return priceDrop(changes, { ...listing, events }, rules, now)?.from ?? null;
  }

  /** Yaklaşık konum: seçilen birimin merkezi; tam adres tutulmaz (KVKK/GDPR). */
  private async location(market: Market, locale: Locale, listing: ListingRow) {
    if (!listing.placeId) return null;
    const [path, point] = await Promise.all([
      this.places.chain(market, locale, listing.placeId),
      this.places.coordinates(market, listing.placeId),
    ]);
    return { path, neighborhood: listing.neighborhood, approximate: point };
  }

  private price(priceMinor: bigint | null, currency: string) {
    return priceMinor === null ? null : { amountMinor: Number(priceMinor), currency };
  }

  // --- Süre dolumu ------------------------------------------------------------------------

  /** Süresi dolan yayındaki ve pasif ilanları kapatır (BullMQ taraması). */
  async expireDue(market: Market, now = new Date()): Promise<number> {
    const db = this.databases.db(market);
    let total = 0;
    for (;;) {
      const due = await db.listing.findMany({
        where: { status: { in: ['ACTIVE', 'PASSIVE'] }, expiresAt: { lte: now } },
        select: { id: true, status: true },
        take: 500,
      });
      if (due.length === 0) return total;
      await db.$transaction(async (tx) => {
        for (const status of ['ACTIVE', 'PASSIVE'] as const) {
          const ids = due.filter((d) => d.status === status).map((d) => d.id);
          if (ids.length === 0) continue;
          await tx.listing.updateMany({
            where: { id: { in: ids }, status },
            data: { status: 'EXPIRED' },
          });
          await tx.listingEvent.createMany({
            data: ids.map((listingId) => ({ listingId, fromStatus: status, toStatus: 'EXPIRED' })),
          });
        }
      });
      total += due.length;
    }
  }

  // --- Yardımcılar --------------------------------------------------------------------------

  private async byId(market: Market, id: string): Promise<ListingRow> {
    const listing = UUID.test(id)
      ? await this.databases.db(market).listing.findUnique({ where: { id } })
      : null;
    if (!listing) throw notFound();
    return listing;
  }

  /** Başkasının ilanı da "bulunamadı" (varlığı sızdırılmaz). */
  private async owned(auth: AuthUser, id: string): Promise<ListingRow> {
    const listing = await this.byId(auth.market, id);
    if (listing.sellerId !== auth.userId) throw notFound();
    return listing;
  }

  private async event(
    tx: Tx,
    listingId: string,
    fromStatus: ListingStatus | null,
    toStatus: ListingStatus,
    actorId: string | null,
    reason?: string,
  ) {
    await tx.listingEvent.create({
      data: { listingId, fromStatus, toStatus, actorId, reason: reason ?? null },
    });
  }

  private async staffAudit(
    tx: Tx,
    market: Market,
    action: (typeof AUDIT_ACTIONS)['listingApproved' | 'listingRejected'],
    actor: AuthUser,
    meta: RequestMeta,
    targetId: string,
    metadata: Record<string, string> = {},
  ) {
    const details = {
      ...metadata,
      ...(actor.market !== market ? { actorMarket: actor.market } : {}),
    };
    await this.audit.record(tx, market, {
      action,
      actorId: actor.userId,
      targetId,
      meta,
      ...(Object.keys(details).length > 0 ? { metadata: details } : {}),
    });
  }
}

/** İlk fiyat (yayın anında) ve her değişiklikten sonraki fiyat, zaman sırasıyla. */
function priceHistory(
  changes: readonly { oldPriceMinor: bigint; newPriceMinor: bigint; createdAt: Date }[],
  start: Date,
): { at: string; amountMinor: number }[] {
  const [first] = changes;
  if (!first) return [];
  return [
    { at: start.toISOString(), amountMinor: Number(first.oldPriceMinor) },
    ...changes.map((c) => ({
      at: c.createdAt.toISOString(),
      amountMinor: Number(c.newPriceMinor),
    })),
  ];
}
