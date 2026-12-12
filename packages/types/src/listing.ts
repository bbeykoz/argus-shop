/**
 * İlan kuralları (ADR-0012): API doğrular, web sihirbazı aynı kurallarla formu çizer. Market'e
 * göre değişen ayarlar (süre, fotoğraf sayısı, fiyat üst sınırı) burada değil,
 * `@argus/config` market ayarlarındadır.
 */

export const LISTING_TYPES = [
  'PHYSICAL',
  'REAL_ESTATE',
  'VEHICLE',
  'SERVICE',
  'JOB',
  'DIGITAL',
] as const;
export type ListingType = (typeof LISTING_TYPES)[number];

export const LISTING_STATUSES = [
  'DRAFT',
  'PENDING_REVIEW',
  'ACTIVE',
  /** Güvenli ödemeli siparişte: ödeme beklenirken ve teslim tamamlanana kadar (Faz 5c). */
  'RESERVED',
  'PASSIVE',
  'SOLD',
  'EXPIRED',
  'REJECTED',
] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

/** İçeriği düzenlenebilen durumlar. Satılmış ve süresi dolmuş ilan düzenlenmez. */
export const EDITABLE_STATUSES: readonly ListingStatus[] = [
  'DRAFT',
  'PENDING_REVIEW',
  'ACTIVE',
  'PASSIVE',
  'REJECTED',
];

export const DELIVERY_OPTIONS = ['PICKUP', 'SHIPPING', 'DIGITAL'] as const;
export type DeliveryOption = (typeof DELIVERY_OPTIONS)[number];

export const TITLE_MIN = 10;
export const TITLE_MAX = 100;
export const DESCRIPTION_MIN = 20;
export const DESCRIPTION_MAX = 5000;
export const NEIGHBORHOOD_MAX = 100;

/** Seçilebilen teslimat seçenekleri: dijital ürün yalnızca dijital, diğerleri elden/kargo. */
export function allowedDelivery(type: ListingType): readonly DeliveryOption[] {
  return type === 'DIGITAL' ? ['DIGITAL'] : ['PICKUP', 'SHIPPING'];
}

/** Fiziksel üründe en az bir teslimat seçeneği zorunlu; dijitalde dijital teslim. */
export const deliveryRequired = (type: ListingType) => type === 'PHYSICAL' || type === 'DIGITAL';

/**
 * Güvenli Öde (Faz 5) fiziksel ürün, araç ve dijitalde; emlakta yalnızca kapora olarak
 * (Faz 8h: kapora kategorilerinde tam tutarlı güvenli ödeme yerine kapora alınır).
 */
export const safePaymentAllowed = (type: ListingType) =>
  type === 'PHYSICAL' || type === 'REAL_ESTATE' || type === 'VEHICLE' || type === 'DIGITAL';

/** İş ilanında fiyat (maaş) isteğe bağlı; diğerlerinde zorunlu. */
export const priceRequired = (type: ListingType) => type !== 'JOB';

/** Dijital üründe konum gerekmez. */
export const placeRequired = (type: ListingType) => type !== 'DIGITAL';

/** Pazarlık ve takas fiyatı olan ilanlarda anlamlı; iş ilanında yok. */
export const tradeOptionsAllowed = (type: ListingType) => type !== 'JOB';

/**
 * İlan adresinin dile bağlı olmayan parçası: `<başlıktan slug>-<kimlik>`. Slug yalnızca okunur
 * adres içindir; ilan kimlikle bulunur, slug eşleşmezse kanonik adrese yönlendirilir.
 */
export function listingSlugParam(slug: string, id: string): string {
  return slug ? `${slug}-${id}` : id;
}

const TRAILING_UUID = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** `slug-kimlik` parçasından ilan kimliği; geçersizse `undefined`. */
export function listingIdFromParam(param: string): string | undefined {
  return TRAILING_UUID.exec(param.toLowerCase())?.[1];
}
