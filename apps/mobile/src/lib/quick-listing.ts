import {
  depositBounds,
  getMarketConfig,
  isDepositCategory,
  type ParcelSize,
  type ShippingPayer,
} from '@argus/config';
import { formatAmountInput, parseAmountInput } from '@argus/i18n';
import {
  allowedDelivery,
  deliveryRequired,
  DESCRIPTION_MAX,
  DESCRIPTION_MIN,
  money,
  NEIGHBORHOOD_MAX,
  placeRequired,
  priceRequired,
  safePaymentAllowed,
  TITLE_MAX,
  TITLE_MIN,
  tradeOptionsAllowed,
  type DeliveryOption,
  type ListingType,
  type Locale,
  type Market,
} from '@argus/types';
import type { AttributeDef, OwnListing, OwnPhoto } from './api/sell-types';
import {
  attributeFormValues,
  attributeIssues,
  attributePayload,
  type AttributeForm,
} from './attribute-form';

/** Mobilde hızlı ilanla verilen türler (9d kararı); dijital ve iş ilanı sitede tamamlanır. */
export const MOBILE_TYPES: readonly ListingType[] = [
  'PHYSICAL',
  'VEHICLE',
  'REAL_ESTATE',
  'SERVICE',
];
export const isMobileType = (type: ListingType) => MOBILE_TYPES.includes(type);

export const STEPS = ['photos', 'details', 'price', 'location', 'preview'] as const;
export type Step = (typeof STEPS)[number];

/** İlan türüne göre adımlar (konum dijital üründe yok; mobil türlerin hepsinde var). */
export function stepsFor(type: ListingType | null): readonly Step[] {
  return type && !placeRequired(type) ? STEPS.filter((s) => s !== 'location') : STEPS;
}

/** Cihazda hazırlanmış fotoğraf (JPEG, uzun kenar en çok 2048 px). */
export interface LocalPhoto {
  readonly id: string;
  readonly uri: string;
  readonly width: number;
  readonly height: number;
}

export interface DraftCategory {
  readonly id: string;
  readonly name: string;
  readonly parents: readonly string[];
  readonly listingType: ListingType;
  /** Kökten kategori anahtarları (kapora ve komisyon kuralları için). */
  readonly keys: readonly string[];
}

/** Hızlı ilan taslağı: kullanıcının yazdığı metinler, gönderilene kadar olduğu gibi. */
export interface QuickDraft {
  readonly listingId: string | null;
  readonly photos: readonly LocalPhoto[];
  readonly title: string;
  readonly description: string;
  readonly category: DraftCategory | null;
  readonly attributes: AttributeForm;
  readonly priceText: string;
  readonly negotiable: boolean;
  readonly swap: boolean;
  readonly delivery: readonly DeliveryOption[];
  readonly safePayment: boolean;
  readonly parcelSize: ParcelSize;
  readonly shippingPayer: ShippingPayer;
  readonly depositText: string;
  readonly place: { readonly id: string; readonly name: string } | null;
  readonly neighborhood: string;
}

export const EMPTY_DRAFT: QuickDraft = {
  listingId: null,
  photos: [],
  title: '',
  description: '',
  category: null,
  attributes: {},
  priceText: '',
  negotiable: false,
  swap: false,
  delivery: [],
  safePayment: false,
  parcelSize: 'M',
  shippingPayer: 'BUYER',
  depositText: '',
  place: null,
  neighborhood: '',
};

/** Alan → `mobile:sell.errors.*` anahtarı. */
export type Issues = Readonly<Record<string, string>>;

/** En az ve en çok fotoğraf: hızlı ilan fotoğrafla başlar (en az 1). */
export function photoLimits(market: Market, type: ListingType | null) {
  const rules = getMarketConfig(market).listing.photos;
  return { min: Math.max(1, type ? (rules.minByType[type] ?? 0) : 0), max: rules.max };
}

export function photoIssues(draft: QuickDraft, market: Market): Issues {
  const { min, max } = photoLimits(market, draft.category?.listingType ?? null);
  if (draft.photos.length < min) return { photos: 'photosMin' };
  if (draft.photos.length > max) return { photos: 'photosMax' };
  return {};
}

export function detailsIssues(
  draft: QuickDraft,
  defs: readonly AttributeDef[],
  locale: Locale,
): Issues {
  const issues: Record<string, string> = {};
  const title = draft.title.trim();
  if (title.length < TITLE_MIN || title.length > TITLE_MAX) issues.title = 'title';
  if (!draft.category) issues.categoryId = 'category';
  else if (!isMobileType(draft.category.listingType)) issues.categoryId = 'categoryWeb';
  const description = draft.description.trim();
  if (description.length < DESCRIPTION_MIN || description.length > DESCRIPTION_MAX) {
    issues.description = 'description';
  }
  for (const [key, code] of Object.entries(attributeIssues(defs, draft.attributes, locale))) {
    issues[`attributes.${key}`] = `attribute.${code}`;
  }
  return issues;
}

export interface PriceContext {
  readonly market: Market;
  readonly locale: Locale;
  readonly type: ListingType;
  readonly categoryKeys: readonly string[];
}

const amount = (text: string, ctx: PriceContext) =>
  text.trim() === ''
    ? null
    : parseAmountInput(text.trim(), getMarketConfig(ctx.market).currency, ctx.locale);

/** Kapora kategorisi mi (araç, emlak; ADR-0060)? Orada Güvenli Öde kaporadır. */
export function depositMode(ctx: Pick<PriceContext, 'market' | 'categoryKeys'>): boolean {
  return isDepositCategory(getMarketConfig(ctx.market).deposit, ctx.categoryKeys);
}

/** Fiyata göre kapora aralığı; fiyat yoksa veya aralık boşsa null. */
export function depositRange(draft: QuickDraft, ctx: PriceContext) {
  const config = getMarketConfig(ctx.market);
  const price = amount(draft.priceText, ctx);
  return price && price > 0 ? depositBounds(config.deposit, money(price, config.currency)) : null;
}

export function priceIssues(draft: QuickDraft, ctx: PriceContext): Issues {
  const issues: Record<string, string> = {};
  const price = amount(draft.priceText, ctx);
  if (draft.priceText.trim() !== '' && price === null) issues.priceMinor = 'priceInvalid';
  else if (priceRequired(ctx.type) && (price === null || price <= 0)) {
    issues.priceMinor = 'priceRequired';
  }
  if (deliveryRequired(ctx.type) && draft.delivery.length === 0) issues.delivery = 'delivery';
  if (draft.safePayment && safePaymentAllowed(ctx.type) && depositMode(ctx)) {
    const bounds = depositRange(draft, ctx);
    const deposit = amount(draft.depositText, ctx);
    if (!bounds) issues.depositMinor = 'depositPrice';
    else if (deposit === null || deposit < bounds.minMinor || deposit > bounds.maxMinor) {
      issues.depositMinor = 'depositRange';
    }
  }
  return issues;
}

export function locationIssues(draft: QuickDraft, type: ListingType): Issues {
  const issues: Record<string, string> = {};
  if (placeRequired(type) && !draft.place) issues.placeId = 'place';
  if (draft.neighborhood.trim().length > NEIGHBORHOOD_MAX) issues.neighborhood = 'neighborhood';
  return issues;
}

/** Taslak oluşturma ve ayrıntılar adımının gövdesi. */
export function detailsPayload(
  draft: QuickDraft,
  defs: readonly AttributeDef[],
  locale: Locale,
): Record<string, unknown> {
  return {
    categoryId: draft.category!.id,
    title: draft.title.trim(),
    description: draft.description.trim(),
    attributes: attributePayload(defs, draft.attributes, locale),
  };
}

/** Fiyat ve seçenekler adımının gövdesi (türün izin vermediği alanlar gönderilmez). */
export function pricePayload(draft: QuickDraft, ctx: PriceContext): Record<string, unknown> {
  const allowed = allowedDelivery(ctx.type);
  const safe = draft.safePayment && safePaymentAllowed(ctx.type);
  const deposit = depositMode(ctx);
  return {
    priceMinor: amount(draft.priceText, ctx),
    ...(tradeOptionsAllowed(ctx.type) ? { negotiable: draft.negotiable, swap: draft.swap } : {}),
    delivery: draft.delivery.filter((d) => allowed.includes(d)),
    safePayment: safe,
    parcelSize: draft.parcelSize,
    shippingPayer: draft.shippingPayer,
    ...(deposit ? { depositMinor: safe ? amount(draft.depositText, ctx) : null } : {}),
  };
}

export function locationPayload(draft: QuickDraft): Record<string, unknown> {
  const neighborhood = draft.neighborhood.trim();
  return { placeId: draft.place?.id ?? null, neighborhood: neighborhood || null };
}

/** API'nin alan hatası hangi adımda düzeltilir? */
export function stepForField(field: string): Step {
  if (field === 'photos') return 'photos';
  if (
    [
      'priceMinor',
      'negotiable',
      'swap',
      'delivery',
      'safePayment',
      'parcelSize',
      'shippingPayer',
      'depositMinor',
    ].includes(field)
  ) {
    return 'price';
  }
  if (field === 'placeId' || field === 'neighborhood') return 'location';
  return 'details';
}

/** Taslakta sorunlu ilk adım (ön izlemeden yayına geçerken). */
export function firstStepWithIssues(issues: Readonly<Record<Step, Issues>>): Step | null {
  return STEPS.find((step) => Object.keys(issues[step]).length > 0) ?? null;
}

/** Bütün adımların istemci denetimi (yayın öncesi ve taslağa devamda ilk eksik adım). */
export function allIssues(
  draft: QuickDraft,
  defs: readonly AttributeDef[],
  ctx: Pick<PriceContext, 'market' | 'locale'>,
): Record<Step, Issues> {
  const type = draft.category?.listingType ?? 'PHYSICAL';
  return {
    photos: photoIssues(draft, ctx.market),
    details: detailsIssues(draft, defs, ctx.locale),
    price: priceIssues(draft, { ...ctx, type, categoryKeys: draft.category?.keys ?? [] }),
    location: locationIssues(draft, type),
    preview: {},
  };
}

/** Sunucudaki taslaktan devam: ilk eksik adım; eksik yoksa ön izleme. */
export function resumeStep(
  draft: QuickDraft,
  defs: readonly AttributeDef[],
  ctx: Pick<PriceContext, 'market' | 'locale'>,
): Step {
  if (draft.category && !isMobileType(draft.category.listingType)) return 'details';
  return firstStepWithIssues(allIssues(draft, defs, ctx)) ?? 'preview';
}

/** Sunucudaki fotoğrafın cihazdaki karşılığı; yerel kimlik sunucu kimliğinden türetilir. */
export const remotePhotoId = (photoId: string) => `remote-${photoId}`;

export interface ResumedDraft {
  readonly draft: QuickDraft;
  /** Yerel fotoğraf kimliği → sunucudaki fotoğraf kimliği. */
  readonly uploaded: Readonly<Record<string, string>>;
  /** İşlenemeyen fotoğraflar: yayına engel olmasın diye silinir. */
  readonly failed: readonly string[];
}

/**
 * Sunucudaki taslak (`GET /v1/me/listings/:id`) → hızlı ilan formu. Tutarlar ve sayılar dilin
 * ayırıcılarıyla yazılır (kullanıcı yazmış gibi); işlenmekte olan fotoğraf da yüklenmiş sayılır.
 */
export function draftFromOwn(
  own: OwnListing,
  defs: readonly AttributeDef[],
  ctx: Pick<PriceContext, 'market' | 'locale'>,
): ResumedDraft {
  const currency = getMarketConfig(ctx.market).currency;
  const amountText = (minor: number | null | undefined) =>
    minor === null || minor === undefined ? '' : formatAmountInput(minor, currency, ctx.locale);
  const path = own.category?.path ?? [];
  const leaf = path.at(-1);
  const category: DraftCategory | null =
    own.category && leaf
      ? {
          id: own.category.id,
          name: leaf.name,
          parents: path.slice(0, -1).map((c) => c.name),
          listingType: own.category.listingType,
          keys: path.map((c) => c.key),
        }
      : null;
  const kept = own.photos.filter((p: OwnPhoto) => p.status !== 'FAILED');
  const photos: LocalPhoto[] = kept.map((p) => ({
    id: remotePhotoId(p.id),
    uri: p.medium ?? p.thumb ?? '',
    width: p.width ?? 0,
    height: p.height ?? 0,
  }));
  const places = own.location?.path ?? [];
  const place =
    own.placeId && places.length > 0
      ? {
          id: own.placeId,
          name: places
            .slice(-2)
            .reverse()
            .map((p) => p.name)
            .join(', '),
        }
      : null;
  return {
    draft: {
      ...EMPTY_DRAFT,
      listingId: own.id,
      photos,
      title: own.title ?? '',
      description: own.description ?? '',
      category,
      attributes: attributeFormValues(defs, own.values ?? {}, ctx.locale),
      priceText: amountText(own.priceMinor),
      negotiable: own.negotiable ?? false,
      swap: own.swap ?? false,
      delivery: own.delivery ?? [],
      safePayment: own.safePayment ?? false,
      parcelSize: own.parcelSize ?? EMPTY_DRAFT.parcelSize,
      shippingPayer: own.shippingPayer ?? EMPTY_DRAFT.shippingPayer,
      depositText: amountText(own.depositMinor),
      place,
      neighborhood: own.location?.neighborhood ?? '',
    },
    uploaded: Object.fromEntries(kept.map((p) => [remotePhotoId(p.id), p.id])),
    failed: own.photos.filter((p) => p.status === 'FAILED').map((p) => p.id),
  };
}
