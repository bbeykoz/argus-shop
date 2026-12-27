import type { AttributeType, Currency, Locale, ListingStatus, ListingType } from '@argus/types';

/** Keşif ekranlarının kullandığı API yanıtları (web `listing-api.ts` ile aynı biçim). */

export interface MoneyView {
  readonly amountMinor: number;
  readonly currency: Currency;
}

/** `GET /v1/categories`: marketin görünür kategori ağacı, istenen dilde. */
export interface CategoryNode {
  readonly id: string;
  readonly key: string;
  readonly name: string;
  readonly slug: string;
  readonly listingType: ListingType;
  readonly icon: string | null;
  readonly children: readonly CategoryNode[];
}

/** Liste kartı (arama, vitrin, benzer ilanlar, favoriler). */
export interface ListingCard {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly status: ListingStatus;
  readonly price: MoneyView | null;
  readonly cover: string | null;
  /** En alttaki iki yer adı, alttan üste (ör. Kadıköy, İstanbul). */
  readonly place: readonly string[];
  readonly safePayment: boolean;
  readonly publishedAt: string | null;
  readonly highlights?: {
    readonly urgent: boolean;
    readonly bold: boolean;
    readonly frame: boolean;
  };
  /** Dijital ilan (arama kartı, giydirme e2): teslim süresi ve oyunu. */
  readonly deliveryTime?: DeliveryTime | null;
  readonly game?: {
    readonly value: string;
    readonly name: string;
    readonly imageUrl: string | null;
  } | null;
}

/** `GET /v1/games` satırı (Tüm Oyunlar). */
export interface GameItem {
  readonly value: string;
  readonly name: string;
  readonly imageUrl: string | null;
  /** Yayındaki ilan sayısı; bilinmiyorsa null. */
  readonly count: number | null;
  readonly isNew: boolean;
  readonly isPopular: boolean;
  /** Hesap satışı yasak oyun: hesap türleri gösterilmez. */
  readonly accountsBanned: boolean;
}

/** Dijital teslim süresi: `medianSeconds` gerçek teslimlerin ortancası; az veride null. */
export interface DeliveryTime {
  readonly instant: boolean;
  readonly medianSeconds: number | null;
}

export type { AttributeType } from '@argus/types';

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

/** `GET /v1/search` (ADR-0020). */
export interface SearchResult {
  readonly total: { readonly value: number; readonly exact: boolean };
  readonly items: readonly ListingCard[];
  readonly nextCursor: string | null;
  /** Ücretli öne çıkarılmış ilanlar (yalnızca ilk sayfada). */
  readonly promoted?: readonly ListingCard[];
  readonly facets: {
    readonly categories: readonly {
      readonly id: string;
      readonly name: string;
      readonly slug: string;
      readonly count: number;
    }[];
    readonly price: { readonly min: number | null; readonly max: number | null };
    readonly attributes: readonly FacetView[];
  };
}

/** `GET /v1/search/suggest` */
export interface Suggestions {
  readonly categories: readonly {
    readonly id: string;
    readonly name: string;
    /** Kökten üst kategoriler (ör. İkinci El ve Sıfır, Elektronik). */
    readonly parents?: readonly string[];
  }[];
  readonly queries: readonly string[];
}

export interface PhotoView {
  readonly id: string;
  readonly thumb: string;
  readonly medium: string;
  readonly large: string;
  readonly width: number;
  readonly height: number;
}

export interface DisplayAttribute {
  readonly key: string;
  readonly type: AttributeType;
  readonly name: string;
  readonly unit: string | null;
  readonly value: string | number | boolean | readonly string[];
  readonly label: string | null;
}

export interface SellerView {
  readonly id: string;
  readonly displayName: string;
  readonly avatarUrl: string | null;
  readonly type: 'INDIVIDUAL' | 'BUSINESS';
  readonly memberSince: string;
  readonly badges: readonly string[];
  readonly stats?: { readonly rating: number | null; readonly reviewCount: number };
  /** Etkin abonelikli mağaza; yoksa null. */
  readonly store?: { readonly slug: string; readonly name: string } | null;
}

/** `GET /v1/listings/:id`: herkese açık ilan. */
export interface PublicListing {
  readonly id: string;
  readonly slug: string;
  readonly status: ListingStatus;
  readonly title: string;
  readonly description: string;
  readonly originalLocale: Locale;
  readonly category: {
    readonly id: string;
    readonly listingType: ListingType;
    readonly path: readonly { readonly id: string; readonly key?: string; readonly name: string }[];
  };
  readonly attributes: readonly DisplayAttribute[];
  readonly price: MoneyView | null;
  readonly previousPrice: MoneyView | null;
  readonly negotiable: boolean;
  readonly swap: boolean;
  /** Teslim şekilleri (Güvenli Öde seçenekleri, ADR-0076). */
  readonly delivery?: readonly string[];
  readonly safePayment: boolean;
  /** Mağaza ürünü sepete eklenebilir (ADR-0100). */
  readonly cartable?: boolean;
  /** Mağaza stoğu: seçilebilen en çok adet (0: tükendi); tek üründe null. */
  readonly stock?: { readonly max: number; readonly left: number | null } | null;
  readonly deposit: MoneyView | null;
  readonly location: {
    readonly path: readonly { readonly id: string; readonly name: string }[];
    readonly neighborhood: string | null;
  } | null;
  readonly seller: SellerView;
  readonly photos: readonly PhotoView[];
  /** Dijital ilanda teslim süresi ve satılabilir adet (giydirme e3); diğer ilanda null. */
  readonly deliveryTime?: DeliveryTime | null;
  readonly digitalStock?: number | null;
  readonly publishedAt: string | null;
}

export interface FavoriteItem {
  readonly id: string;
  readonly listingId: string;
  readonly priceAtSave: MoneyView | null;
  /** Yayından kalkan ilanda boş. */
  readonly listing: ListingCard | null;
}

export interface Page<T> {
  readonly items: readonly T[];
  readonly nextCursor: string | null;
}

/** Herkese açık soru (giydirme e3, ADR-0108); soranın adı maskeli, hesabı silinmişse null. */
export interface PublicQuestion {
  readonly id: string;
  readonly text: string;
  readonly author: string | null;
  readonly createdAt: string;
  readonly answer: string | null;
  readonly answeredAt: string | null;
}

/** `GET /v1/listings/:id/questions` */
export interface QuestionPage extends Page<PublicQuestion> {
  readonly enabled: boolean;
  readonly count: number;
}

/** `GET /v1/places?parent=` (il / ilçe; BG'de област / община). */
export interface PlaceView {
  readonly id: string;
  readonly code: string;
  readonly level: number;
  readonly name: string;
  readonly lat: number | null;
  readonly lng: number | null;
}

/** `GET /v1/me/listings`: İlanlarım satırı (her durumda). */
export interface MyListing {
  readonly id: string;
  readonly title: string;
  readonly status: ListingStatus;
  readonly price: MoneyView | null;
  readonly category: { readonly id: string; readonly name: string };
  readonly cover: string | null;
  readonly publishedAt: string | null;
  readonly expiresAt: string | null;
  readonly updatedAt: string;
  readonly rejectCode: string | null;
  readonly rejectReason: string | null;
}

/** `GET /v1/me/listings/counts`: durum başına ilan sayısı (olmayan durum gelmez). */
export type MyListingCounts = Partial<Record<ListingStatus, number>>;
