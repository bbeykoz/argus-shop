import type { Currency, DeliveryOption, ListingStatus, ListingType, Locale } from '@argus/types';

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

export type AttributeType = 'TEXT' | 'NUMBER' | 'SELECT' | 'MULTISELECT' | 'DATE' | 'BOOLEAN';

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
  readonly trustScore: number;
}

export interface ListingView {
  readonly id: string;
  /** Başlıktan üretilen adres parçası (adres: `slug-id`). */
  readonly slug: string;
  readonly status: ListingStatus;
  readonly title: string;
  readonly description: string;
  readonly originalLocale: Locale;
  readonly category: {
    readonly id: string;
    readonly listingType: ListingType;
    readonly path: readonly { readonly id: string; readonly name: string; readonly slug: string }[];
  };
  readonly attributes: readonly DisplayAttribute[];
  readonly price: MoneyView | null;
  readonly previousPrice: MoneyView | null;
  readonly negotiable: boolean;
  readonly swap: boolean;
  readonly delivery: readonly DeliveryOption[];
  readonly safePayment: boolean;
  readonly location: {
    readonly path: readonly PlaceView[];
    readonly neighborhood: string | null;
    readonly approximate: { readonly lat: number; readonly lng: number } | null;
  } | null;
  readonly seller: SellerView;
  readonly publishedAt: string | null;
  readonly updatedAt: string;
}

/** Herkese açık ilan sayfası: yalnızca hazır fotoğraflar. */
export interface PublicListing extends ListingView {
  readonly photos: readonly PhotoView[];
}

/** Vitrin kartı (liste, benzer ilanlar, favoriler, profil). */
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
}

export interface FavoriteItem {
  readonly id: string;
  readonly listingId: string;
  readonly listId: string | null;
  readonly notify: boolean;
  readonly createdAt: string;
  readonly priceAtSave: MoneyView | null;
  /** Yayından kalkan ilanda boş. */
  readonly listing: ListingCard | null;
}

export interface FavoriteList {
  readonly id: string;
  readonly name: string;
  readonly count: number;
}

export const BROWSE_SORTS = ['newest', 'priceAsc', 'priceDesc'] as const;
export type BrowseSort = (typeof BROWSE_SORTS)[number];

/** Liste filtreleri (API adlarıyla; tutarlar kuruş/cent). */
export interface BrowseFilters {
  readonly placeId?: string;
  readonly priceMin?: number;
  readonly priceMax?: number;
  readonly sort?: BrowseSort;
}

export interface SavedSearch {
  readonly id: string;
  readonly name: string;
  readonly categoryId: string | null;
  readonly category: { readonly id: string; readonly name: string; readonly slug: string } | null;
  readonly filters: BrowseFilters;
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
    readonly name: string;
    readonly slug: string;
  }[];
  readonly children: readonly {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  }[];
  /** Diğer dillerdeki adres parçaları (hreflang). */
  readonly slugs: Partial<Record<Locale, string>>;
}

/** Sahibinin görünümü: düzenleme formu için ham değerlerle. */
export interface OwnListing extends Omit<ListingView, 'photos'> {
  readonly photos: readonly OwnPhoto[];
  readonly values: Readonly<Record<string, unknown>>;
  readonly priceMinor: number | null;
  readonly placeId: string | null;
  readonly expiresAt: string | null;
  readonly renewCount: number;
  readonly rejectCode: string | null;
  readonly rejectReason: string | null;
}

export interface ListingSummary {
  readonly id: string;
  readonly title: string;
  readonly status: ListingStatus;
  readonly price: MoneyView | null;
  readonly category: { readonly id: string; readonly name: string | null };
  readonly cover: string | null;
  readonly publishedAt: string | null;
  readonly expiresAt: string | null;
  readonly updatedAt: string;
  readonly rejectCode: string | null;
  readonly rejectReason: string | null;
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
