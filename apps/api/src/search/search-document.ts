import {
  BODY_PARTS,
  BODY_STATES,
  isPropertyIndexCategory,
  type BodyState,
  type PromotionKind,
} from '@argus/config';
import type { AttributeType } from '../catalog/attribute-schema.js';
import { dropPercent, type PriceDrop } from '../listings/price-drop.js';
import { unpackVector } from '../photo-search/photo-vector.js';

/**
 * Bir ilanın arama dizinindeki belgesi (ADR-0019). Yalnızca arama, süzme, sıralama ve kart için
 * gerekenler: dile göre adlar (kategori, yer) sorgu anında önbellekten çözülür, aranabilmeleri
 * için üç dildeki metinleri ayrıca `categoryText` ve `placeText` alanlarına yazılır.
 */
/** Satır önizlemesinde fare ile gezilen fotoğraf sayısı (giydirme b1). */
export const PREVIEW_PHOTOS = 5;

export interface ListingDocument {
  readonly id: string;
  /** İlan numarası (ADR-0140): aramaya yazılınca ilanı bulur. */
  readonly number: string | null;
  readonly title: string;
  readonly description: string;
  readonly categoryText: readonly string[];
  readonly attributeText: readonly string[];
  readonly placeText: readonly string[];
  readonly originalLocale: string;
  readonly categoryId: string;
  readonly categoryPath: readonly string[];
  readonly listingType: string;
  readonly attrs: Readonly<Record<string, number | string | boolean | readonly string[]>>;
  readonly priceMinor: number | null;
  readonly currency: string;
  readonly negotiable: boolean;
  readonly swap: boolean;
  readonly delivery: readonly string[];
  readonly safePayment: boolean;
  readonly placeId: string | null;
  readonly placePath: readonly string[];
  readonly location: { readonly lat: number; readonly lon: number } | null;
  readonly sellerId: string;
  readonly sellerBusiness: boolean;
  readonly photoCount: number;
  /** Onaylanmış videosu var (rakip 3b): karttaki rozet. */
  readonly hasVideo: boolean;
  /** Favoriye ekleyen kullanıcı sayısı (popüler sıralaması, giydirme a). */
  readonly favoriteCount: number;
  /** Mağaza rafları (giydirme d3): kalan stok (tek üründe ve dijitalde null), satış adedi. */
  readonly stock: number | null;
  readonly soldCount: number;
  /** Dijital ilanın teslim süresi: kodluda 0, elle teslimde ortanca; bilinmiyorsa null. */
  readonly deliverySeconds: number | null;
  /** Gerçek fiyat düşüşü: önceki fiyat ve rozetin bitişi. */
  readonly dropFromMinor: number | null;
  readonly dropUntil: string | null;
  /** Düşüşün yüzdesi: haftanın fırsatlarının sırası (ADR-0131). */
  readonly dropPercent: number | null;
  /** Satılık ve kiralık konutta metrekare fiyatı: emlak endeksi (ADR-0132). */
  readonly areaPriceMinor: number | null;
  readonly coverKey: string | null;
  /** Vitrin fotoğrafının görsel özeti (rakip 3c); henüz yoksa alan da yok. */
  readonly coverVector?: readonly number[];
  /** Liste satırındaki önizleme fotoğrafları (en fazla `PREVIEW_PHOTOS`). */
  readonly photoKeys: readonly string[];
  /** Boya/değişen özeti (giydirme b2): en az bir parça belirtilmiş mi, değişen/boyalı var mı. */
  readonly bodyKnown: boolean;
  readonly bodyReplaced: boolean;
  readonly bodyPainted: boolean;
  /** Ürün kartı (giydirme c): marka (metin alanı ya da seçim etiketi) ve kargo bedava. */
  readonly brand: string | null;
  readonly freeShipping: boolean;
  readonly publishedAt: string | null;
  readonly updatedAt: string;
  /**
   * Doping bitişleri (ADR-0056): sorgu ve kart "şimdi" ile karşılaştırır, bitince yeniden
   * dizinleme gerekmez.
   */
  readonly showcaseUntil: string | null;
  readonly topUntil: string | null;
  readonly urgentUntil: string | null;
  readonly boldUntil: string | null;
  readonly frameUntil: string | null;
  /** Mağaza (ADR-0057): etkin aboneliklerin en geç bitişine kadar kartta ve süzgeçte. */
  readonly storeSlug: string | null;
  readonly storeName: string | null;
  readonly storeUntil: string | null;
}

export interface DocumentAttribute {
  readonly key: string;
  readonly type: AttributeType;
  /** Seçimli alanlarda değer → üç dildeki etiketler. */
  readonly labels: ReadonlyMap<string, readonly string[]>;
}

export interface DocumentSource {
  readonly listing: {
    readonly id: string;
    /** Eski kaynakta yok. */
    readonly number?: number;
    readonly title: string;
    readonly description: string;
    readonly originalLocale: string;
    readonly categoryId: string;
    readonly attributes: unknown;
    readonly priceMinor: bigint | null;
    readonly currency: string;
    readonly negotiable: boolean;
    readonly swap: boolean;
    readonly delivery: readonly string[];
    /** Kargo ücretini kim öder (eski kaynakta yok). */
    readonly shippingPayer?: 'BUYER' | 'SELLER' | undefined;
    readonly safePayment: boolean;
    /** Kalan stok (eski kaynakta yok). */
    readonly stock?: number | null;
    readonly placeId: string | null;
    readonly neighborhood: string | null;
    readonly sellerId: string;
    readonly publishedAt: Date | null;
    readonly updatedAt: Date;
  };
  readonly category: {
    /** İlanın kategorisinin anahtarı (eski kaynakta yok). */
    readonly key?: string;
    /** Kökten ilanın kategorisine kimlikler. */
    readonly path: readonly string[];
    readonly listingType: string;
    /** Yoldaki kategorilerin üç dildeki adları. */
    readonly names: readonly string[];
  };
  readonly attributes: readonly DocumentAttribute[];
  readonly place: {
    readonly path: readonly string[];
    readonly names: readonly string[];
    readonly location: { readonly lat: number; readonly lng: number } | null;
  } | null;
  readonly sellerBusiness: boolean;
  readonly photos: {
    readonly count: number;
    readonly coverKey: string | null;
    /** Sıralı fotoğraf anahtarları (satır önizlemesi); verilmezse yalnızca kapak. */
    readonly keys?: readonly string[];
    /** Vitrin fotoğrafı ve görsel özeti; `null` hesaplanmadı, boş değer okunamadı. */
    readonly cover?: { readonly id: string; readonly embedding: Uint8Array | null };
  };
  /** Stokta olan beden ve renkler (ADR-0138); seçeneksiz üründe verilmez. */
  readonly variants?: Readonly<Record<string, readonly string[]>>;
  /** Verilmezse videosuz. */
  readonly hasVideo?: boolean;
  /** Favori sayısı; verilmezse 0. */
  readonly favoriteCount?: number;
  /** Penceredeki satış adedi; verilmezse 0. */
  readonly soldCount?: number;
  /** Dijital ilanın teslim süresi; dijital değilse verilmez. */
  readonly deliveryTime?:
    { readonly instant: boolean; readonly medianSeconds: number | null } | undefined;
  readonly priceDrop?: PriceDrop | null;
  /** Bitmemiş dopinglerin ürün başına en geç bitişi. */
  readonly promotions?: ReadonlyMap<PromotionKind, Date>;
  /** Satıcının mağazası ve etkin aboneliklerinin en geç bitişi. */
  readonly store?: { readonly slug: string; readonly name: string; readonly until: Date } | null;
}

/** Alan değerinin dizindeki adı: tipe göre önek (eşlemedeki dinamik şablonlar). */
export function attrField(key: string, type: AttributeType): string | null {
  switch (type) {
    case 'NUMBER':
      return `n_${key}`;
    case 'SELECT':
    case 'MULTISELECT':
      return `k_${key}`;
    case 'BOOLEAN':
      return `b_${key}`;
    case 'DATE':
      return `d_${key}`;
    default:
      return null;
  }
}

const unique = (values: readonly string[]) => [...new Set(values.filter((v) => v.trim() !== ''))];

/** Kaynaktan belge. Şemada olmayan veya tipi uymayan değer dizine yazılmaz. */
export function buildDocument(source: DocumentSource): ListingDocument {
  const { listing } = source;
  // Seçenekli üründe filtre ve arama, ilanın tek değerine değil stoktaki seçeneklere bakar.
  const values = {
    ...(listing.attributes as Readonly<Record<string, unknown>> | null),
    ...source.variants,
  };
  const attrs: Record<string, number | string | boolean | readonly string[]> = {};
  const attributeText: string[] = [];
  for (const def of source.attributes) {
    const value = values[def.key];
    const field = attrField(def.key, def.type);
    if (value === undefined || value === null) continue;
    switch (def.type) {
      case 'NUMBER':
        if (typeof value === 'number' && Number.isFinite(value)) attrs[field!] = value;
        break;
      case 'BOOLEAN':
        if (typeof value === 'boolean') attrs[field!] = value;
        break;
      case 'DATE':
        if (typeof value === 'string') attrs[field!] = value;
        break;
      case 'SELECT':
      case 'MULTISELECT': {
        const picked = ([] as unknown[]).concat(value).filter((v) => typeof v === 'string');
        if (picked.length === 0) break;
        const several = def.type === 'MULTISELECT' || source.variants?.[def.key] !== undefined;
        attrs[field!] = several ? picked : picked[0]!;
        for (const v of picked) attributeText.push(...(def.labels.get(v) ?? [v]));
        break;
      }
      case 'TEXT':
        if (typeof value === 'string') attributeText.push(value);
        break;
    }
  }
  const place = source.place;
  const coverVector = unpackVector(source.photos.cover?.embedding);
  return {
    id: listing.id,
    number: listing.number === undefined ? null : String(listing.number),
    title: listing.title,
    description: listing.description,
    categoryText: unique(source.category.names),
    attributeText: unique(attributeText),
    placeText: unique([...(place?.names ?? []), listing.neighborhood ?? '']),
    originalLocale: listing.originalLocale,
    categoryId: listing.categoryId,
    categoryPath: [...source.category.path],
    listingType: source.category.listingType,
    attrs,
    priceMinor: listing.priceMinor === null ? null : Number(listing.priceMinor),
    currency: listing.currency,
    negotiable: listing.negotiable,
    swap: listing.swap,
    delivery: [...listing.delivery],
    safePayment: listing.safePayment,
    placeId: listing.placeId,
    placePath: [...(place?.path ?? [])],
    location: place?.location ? { lat: place.location.lat, lon: place.location.lng } : null,
    sellerId: listing.sellerId,
    sellerBusiness: source.sellerBusiness,
    photoCount: source.photos.count,
    hasVideo: source.hasVideo ?? false,
    favoriteCount: Math.max(0, source.favoriteCount ?? 0),
    stock: listing.delivery.includes('DIGITAL') ? null : (listing.stock ?? null),
    soldCount: source.soldCount ?? 0,
    deliverySeconds: source.deliveryTime?.instant
      ? 0
      : (source.deliveryTime?.medianSeconds ?? null),
    dropFromMinor: source.priceDrop?.from ?? null,
    dropUntil: source.priceDrop?.until.toISOString() ?? null,
    dropPercent:
      source.priceDrop && listing.priceMinor !== null
        ? dropPercent(source.priceDrop.from, Number(listing.priceMinor))
        : null,
    areaPriceMinor: areaPrice(source, attrs),
    coverKey: source.photos.coverKey,
    ...(coverVector ? { coverVector } : {}),
    photoKeys: (
      source.photos.keys ?? (source.photos.coverKey ? [source.photos.coverKey] : [])
    ).slice(0, PREVIEW_PHOTOS),
    ...bodySummary(values),
    brand: brandOf(source.attributes, values),
    freeShipping: listing.shippingPayer === 'SELLER' && listing.delivery.includes('SHIPPING'),
    publishedAt: listing.publishedAt?.toISOString() ?? null,
    updatedAt: listing.updatedAt.toISOString(),
    showcaseUntil: until(source, 'SHOWCASE'),
    topUntil: until(source, 'TOP'),
    urgentUntil: until(source, 'URGENT'),
    boldUntil: until(source, 'BOLD'),
    frameUntil: until(source, 'FRAME'),
    storeSlug: source.store?.slug ?? null,
    storeName: source.store?.name ?? null,
    storeUntil: source.store?.until.toISOString() ?? null,
  };
}

const until = (source: DocumentSource, kind: PromotionKind) =>
  source.promotions?.get(kind)?.toISOString() ?? null;

function areaPrice(
  { category, listing }: DocumentSource,
  attrs: ListingDocument['attrs'],
): number | null {
  if (!isPropertyIndexCategory(category.key) || listing.priceMinor === null) return null;
  const area = attrs.n_area;
  if (typeof area !== 'number' || area <= 0) return null;
  return Math.round(Number(listing.priceMinor) / area) || null;
}

/** Kart markası: `brand` alanı; metinse kendisi, seçimse ilk etiketi. */
function brandOf(
  attributes: readonly DocumentAttribute[],
  values: Readonly<Record<string, unknown>>,
): string | null {
  const def = attributes.find((a) => a.key === 'brand');
  const value = values.brand;
  if (!def || typeof value !== 'string' || value.trim() === '') return null;
  return def.type === 'TEXT' ? value.trim() : (def.labels.get(value)?.[0] ?? value);
}

const PAINTED: readonly BodyState[] = ['localPaint', 'painted', 'replaced'];

/** Parça alanlarından "Değişensiz" ve "Boyasız" çiplerinin dayandığı özet. */
function bodySummary(values: Readonly<Record<string, unknown>>) {
  const states = BODY_PARTS.map((p) => values[p.key]).filter((v): v is BodyState =>
    (BODY_STATES as readonly unknown[]).includes(v),
  );
  return {
    bodyKnown: states.length > 0,
    bodyReplaced: states.includes('replaced'),
    bodyPainted: states.some((state) => PAINTED.includes(state)),
  };
}
