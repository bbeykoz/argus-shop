import type { CardSpecKey, ParcelSize, SellerLevel, ShippingPayer } from '@argus/config';
import type {
  AttributeType,
  Currency,
  DeliveryOption,
  ListingStatus,
  ListingType,
  Locale,
} from '@argus/types';
import type { FavoriteOffer } from './favorite-offer';
import type { SavedFilters } from './search-url';
import type { ListingVariants } from './variants';

/** API yanıtlarının web tarafındaki biçimi (yalnızca kullanılan alanlar). */

export interface MoneyView {
  readonly amountMinor: number;
  readonly currency: Currency;
}

export interface CategoryNode {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly slug: string;
  readonly listingType: ListingType;
  readonly icon: string | null;
  readonly children: readonly CategoryNode[];
}

export type { AttributeType } from '@argus/types';

export interface OptionView {
  readonly value: string;
  readonly label: string;
}

export interface PublicAttribute {
  readonly key: string;
  readonly type: AttributeType;
  readonly name: string;
  readonly unit: string | null;
  readonly hint: string | null;
  readonly required: boolean;
  readonly filterable: boolean;
  readonly dependsOn: string | null;
  readonly min: number | null;
  readonly max: number | null;
  readonly maxLength: number | null;
  readonly options: readonly OptionView[];
}

export interface CategorySchema {
  readonly categoryId: string;
  readonly listingType: ListingType;
  readonly attributes: readonly PublicAttribute[];
}

export interface PlaceView {
  readonly id: string;
  readonly code: string;
  readonly level: number;
  readonly name: string;
  readonly lat: number | null;
  readonly lng: number | null;
}

export interface PhotoView {
  readonly id: string;
  readonly thumb: string;
  readonly medium: string;
  readonly large: string;
  readonly width: number;
  readonly height: number;
}

export type OwnPhoto =
  | (PhotoView & { readonly status: 'READY'; readonly failReason: null })
  | {
      readonly id: string;
      readonly status: 'PROCESSING' | 'FAILED';
      readonly failReason: string | null;
    };

/** Onaylanmış ilan videosu (rakip 3b): 720p MP4 ve kapağı. */
export interface ListingVideo {
  readonly id: string;
  readonly url: string;
  readonly poster: string;
  readonly width: number;
  readonly height: number;
  readonly durationMs: number;
}

/** Satıcının gördüğü video: işlenme ve onay durumu; `media` yalnızca izlenebilirken. */
export interface OwnListingVideo {
  readonly id: string;
  readonly status: 'PROCESSING' | 'PENDING_REVIEW' | 'READY' | 'REJECTED' | 'FAILED';
  readonly failReason: string | null;
  readonly rejectCode: string | null;
  readonly rejectNote: string | null;
  readonly media: ListingVideo | null;
}

export interface DisplayAttribute {
  readonly key: string;
  readonly type: AttributeType;
  readonly name: string;
  readonly unit: string | null;
  readonly value: string | number | boolean | readonly string[];
  readonly label: string | null;
  /** Çoklu seçimde bütün seçenekler (donanım ızgarası; giydirme b2). */
  readonly options?: readonly { readonly value: string; readonly label: string }[];
}

export interface SellerView {
  readonly id: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly type: 'INDIVIDUAL' | 'BUSINESS';
  readonly memberSince: string;
  readonly badges: readonly string[];
  readonly trustScore: number;
  /** Puan (Faz 8i): ortalama yeterli yorumla, yoksa null. */
  readonly stats?: {
    readonly rating: number | null;
    readonly reviewCount: number;
    readonly totalSales: number;
    readonly level: SellerLevel | null;
  };
  /** Etkin abonelikli mağaza (ADR-0057); yoksa null. */
  readonly store?: { readonly slug: string; readonly name: string } | null;
  /** Tatildeyse dönüş anı (ADR-0136). */
  readonly awayUntil?: string | null;
}

export interface ListingView {
  readonly id: string;
  /** İlan numarası (ADR-0140); önbellekteki eski yanıtta yok. */
  readonly number?: number;
  /** Başlıktan üretilen adres parçası (adres: `slug-id`). */
  readonly slug: string;
  readonly status: ListingStatus;
  readonly title: string;
  readonly description: string;
  readonly originalLocale: Locale;
  readonly category: {
    readonly id: string;
    readonly listingType: ListingType;
    readonly path: readonly {
      readonly id: string;
      readonly key: string;
      readonly name: string;
      readonly slug: string;
    }[];
  };
  readonly attributes: readonly DisplayAttribute[];
  readonly price: MoneyView | null;
  readonly previousPrice: MoneyView | null;
  /** İlk fiyat ve her değişiklik (giydirme b2); değişiklik yoksa boş. Tutarlar ilanın para biriminde. */
  readonly priceHistory?: readonly { readonly at: string; readonly amountMinor: number }[];
  /** Favoriye ekleyen kullanıcı sayısı (giydirme c). */
  readonly favoriteCount?: number;
  readonly negotiable: boolean;
  readonly swap: boolean;
  readonly delivery: readonly DeliveryOption[];
  readonly safePayment: boolean;
  /** Mağaza ürünü sepete eklenebilir (giydirme d2). */
  readonly cartable: boolean;
  /**
   * Mağaza ürününün stoğu (giydirme d3): seçilebilen en çok adet; `left` yalnızca stok azalınca
   * (0: tükendi). Tek üründe null.
   */
  readonly stock: { readonly max: number; readonly left: number | null } | null;
  /** Beden ve renk seçenekleri (ADR-0138); seçeneksiz üründe null. */
  readonly variants?: ListingVariants | null;
  readonly parcelSize: ParcelSize;
  readonly shippingPayer: ShippingPayer;
  /** Kapora (araç, emlak; Faz 8h): varsa "Güvenli Öde" yerine "Kapora öde". */
  readonly deposit: MoneyView | null;
  readonly location: {
    readonly path: readonly PlaceView[];
    readonly neighborhood: string | null;
    readonly approximate: { readonly lat: number; readonly lng: number } | null;
  } | null;
  readonly seller: SellerView;
  /** Dijital ilanın gerçek siparişlerden teslim süresi (giydirme e2); diğer ilanda null. */
  readonly deliveryTime?: DeliveryTime | null;
  /** Dijital ilanda satılabilir adet (giydirme e3); hesapta ve diğer ilanda null. */
  readonly digitalStock?: number | null;
  /** Satıcı tatilde: bu ana kadar satın alınamaz (ADR-0136); anında teslimli kodda null. */
  readonly awayUntil?: string | null;
  readonly publishedAt: string | null;
  readonly updatedAt: string;
  readonly expiresAt?: string | null;
}

/** Herkese açık ilan sayfası: yalnızca hazır fotoğraflar. */
export interface PublicListing extends ListingView {
  readonly photos: readonly PhotoView[];
  /** Onaylanmış video; yoksa null. */
  readonly video: ListingVideo | null;
}

/** Dijital teslim süresi: `medianSeconds` gerçek teslimlerin ortancası; az veride null. */
export interface DeliveryTime {
  readonly instant: boolean;
  readonly medianSeconds: number | null;
}

/** Karttaki mağaza (giydirme d1): puan yeterli yorumla, yoksa null; `verified` mavi tik. */
export interface CardStore {
  readonly slug: string;
  readonly name: string;
  readonly verified: boolean;
  readonly rating: number | null;
  readonly reviewCount: number;
  readonly fast: boolean;
  readonly sales: number;
  readonly level: SellerLevel | null;
}

/** Vitrin kartı (liste, benzer ilanlar, favoriler, profil). */
export interface ListingCard {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly status: ListingStatus;
  readonly price: MoneyView | null;
  /** Metrekare fiyatı: yalnızca satılık emlakta (arama kartı; giydirme b4). */
  readonly unitPrice?: MoneyView;
  readonly cover: string | null;
  /** En alttaki iki yer adı, alttan üste (ör. Kadıköy, İstanbul). */
  readonly place: readonly string[];
  readonly safePayment: boolean;
  readonly publishedAt: string | null;
  /** Satıcının etkin mağazası ve sinyalleri (Faz 8f, giydirme d1; arama kartı); diğer listelerde yok. */
  readonly store?: CardStore | null;
  /** Etkin dopingler (Faz 8e); eski kayıtlarda (son gezilenler) yok. */
  readonly highlights?: {
    readonly urgent: boolean;
    readonly bold: boolean;
    readonly frame: boolean;
  };
  /** Onaylanmış videosu var (rakip 3b); eski kayıtlarda (son gezilenler) yok. */
  readonly hasVideo?: boolean;
  /** Satır önizlemesi küçük görselleri (arama kartı, en fazla 5; giydirme b1). */
  readonly photos?: readonly string[];
  /** Tablo sütunlarının değerleri (seçimlerde etiket); yalnızca `columns` varken. */
  readonly summary?: Readonly<Record<string, string | number>>;
  /** Ürün kartı (giydirme c): favori sayısı, kargo bedava; ikinci el ve modada marka/durum/beden. */
  readonly favoriteCount?: number;
  readonly freeShipping?: boolean;
  readonly facts?: Readonly<Partial<Record<'brand' | 'condition' | 'size', string>>>;
  /** Araç, emlak ve iş makinesi kartında bilgi satırı, gösterim sırasıyla (göze çarpanlar 6). */
  readonly specs?: readonly { readonly key: CardSpecKey; readonly value: string | number }[];
  /**
   * Mağaza ürünü (giydirme d3): son dönemdeki satış adedi, gerçek fiyat düşüşünün önceki fiyatı ve
   * stok (tek üründe null; bol stokta `left` null).
   */
  readonly soldCount?: number;
  readonly previousPrice?: MoneyView | null;
  readonly stock?: { readonly left: number | null } | null;
  /** Dijital ilan (giydirme e2; arama kartı): teslim süresi, oyunu, türü ve satıcısı. */
  readonly deliveryTime?: DeliveryTime;
  readonly game?: {
    readonly value: string;
    readonly name: string;
    readonly imageUrl: string | null;
  } | null;
  /** CS2 skininin dış görünüm kısaltması ve aşınma değeri (ADR-0150). */
  readonly skin?: { readonly code: string; readonly wear: number | null };
  readonly category?: string | null;
  readonly seller?: {
    readonly name: string;
    readonly rating: number | null;
    readonly reviewCount: number;
    readonly sales: number;
    readonly level: SellerLevel | null;
  } | null;
}

/** Tablo görünümü sütunu (arama yanıtı; ad ve birim katalogdan, çevrilmiş). */
export interface TableColumn {
  readonly key: string;
  readonly name: string;
  readonly unit: string | null;
  readonly better: 'lower' | 'higher' | null;
}

export interface FavoriteItem {
  readonly id: string;
  readonly listingId: string;
  readonly listId: string | null;
  readonly notify: boolean;
  /** Kişinin kendine yazdığı not (ADR-0146). */
  readonly note: string | null;
  readonly createdAt: string;
  readonly priceAtSave: MoneyView | null;
  /** Yayından kalkan ilanda boş. */
  readonly listing: ListingCard | null;
  /** Satıcının favorileyenlere verdiği süreli fiyat (ADR-0130). */
  readonly offer: FavoriteOffer | null;
}

export interface FavoriteList {
  readonly id: string;
  readonly name: string;
  readonly count: number;
}

export interface SavedSearch {
  readonly id: string;
  readonly name: string;
  readonly categoryId: string | null;
  readonly category: { readonly id: string; readonly name: string; readonly slug: string } | null;
  readonly filters: SavedFilters;
  readonly notify: boolean;
  readonly createdAt: string;
}

/** Kategori sayfası başlığı (`/v1/categories/slug/:slug`). */
export interface CategoryPage {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly slug: string;
  readonly listingType: ListingType;
  readonly breadcrumb: readonly {
    readonly id: string;
    readonly key: string;
    readonly name: string;
    readonly slug: string;
  }[];
  readonly children: readonly {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  }[];
  /** Diğer dillerdeki adres parçaları. */
  readonly slugs: Partial<Record<Locale, string>>;
  /** Dile göre kökten tam yol (sayfa adresi ve hreflang). */
  readonly paths: Partial<Record<Locale, readonly string[]>>;
}

/** Arama yanıtı (`/v1/search`, ADR-0020). */
export interface SearchResult {
  readonly total: { readonly value: number; readonly exact: boolean };
  readonly items: readonly ListingCard[];
  readonly page: number | null;
  readonly size: number;
  readonly nextCursor: string | null;
  /** Ücretli öne çıkarılmış ilanlar (yalnızca ilk sayfada; Faz 8e). */
  readonly promoted?: readonly ListingCard[];
  /** Kategori tablo dünyasındaysa sütunlar (giydirme b1); yoksa tablo görünümü yok. */
  readonly columns?: readonly TableColumn[];
  /** Sorgudaki yer adı süzgece çevrildiyse: yer ve kalan metin. */
  readonly interpreted: {
    readonly placeId: string;
    readonly text: string;
    readonly place: readonly string[];
  } | null;
  readonly facets: {
    readonly categories: readonly {
      readonly id: string;
      readonly name: string;
      readonly slug: string;
      readonly count: number;
    }[];
    readonly price: { readonly min: number | null; readonly max: number | null };
    readonly attributes: readonly FacetView[];
    /** Metin aramasının sonuçlarının toplandığı kategori. */
    readonly focus?: { readonly id: string; readonly name: string };
  };
}

interface FacetBase {
  readonly key: string;
  readonly type: AttributeType;
  readonly name: string;
  readonly unit: string | null;
  readonly dependsOn: string | null;
}

/** Süzgeç sayımı: seçimli alanda değer sayıları, sayı alanında aralık. */
export type FacetView =
  | (FacetBase & {
      readonly buckets: readonly {
        readonly value: string;
        readonly label: string | null;
        readonly count: number;
      }[];
    })
  | (FacetBase & { readonly min: number | null; readonly max: number | null });

/** Sahibinin görünümü: düzenleme formu için ham değerlerle. */
export interface OwnListing extends Omit<ListingView, 'photos' | 'video'> {
  readonly photos: readonly OwnPhoto[];
  readonly video: OwnListingVideo | null;
  readonly values: Readonly<Record<string, unknown>>;
  readonly priceMinor: number | null;
  readonly depositMinor: number | null;
  readonly placeId: string | null;
  readonly expiresAt: string | null;
  readonly renewCount: number;
  /** Camdaki afişin karekodunu okutanlar (ADR-0143). */
  readonly posterScans?: number;
  readonly rejectCode: string | null;
  readonly rejectReason: string | null;
  readonly digital: DigitalListing | null;
  readonly storeStock: StoreStock | null;
}

/** Mağaza ürününe girilen stok; `count: null` henüz girilmedi (ürün tek). */
export interface StoreStock {
  readonly count: number | null;
}

/** Dijital ilanın teslim türü; elle teslimde satıcının girdiği stok (Faz 6g). */
export interface DigitalListing {
  readonly delivery: 'INSTANT' | 'MANUAL' | 'ACCOUNT';
  readonly stock: number | null;
}

export interface ListingSummary {
  readonly id: string;
  readonly title: string;
  readonly status: ListingStatus;
  readonly price: MoneyView | null;
  readonly category: { readonly id: string; readonly key?: string; readonly name: string | null };
  readonly cover: string | null;
  readonly publishedAt: string | null;
  readonly expiresAt: string | null;
  readonly updatedAt: string;
  readonly rejectCode: string | null;
  readonly rejectReason: string | null;
  readonly digital: DigitalListing | null;
  readonly storeStock: StoreStock | null;
  /** İlanı favorileyen kişi sayısı (kim olduğu gösterilmez). */
  readonly favorites: number;
}

export interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** API yoluna konacak kimlik: yalnızca UUID (yol ekleme denemelerine karşı). */
export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}
