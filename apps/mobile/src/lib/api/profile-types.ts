import type { PresenceState } from '@argus/types';

/** `GET /v1/users/:id`: herkese açık satıcı profili. */
export interface PublicProfile {
  readonly id: string;
  readonly displayName: string;
  readonly bio: string | null;
  readonly avatarUrl: string | null;
  readonly type: 'INDIVIDUAL' | 'BUSINESS';
  readonly memberSince: string;
  readonly badges: readonly string[];
  readonly trustScore: number;
  readonly stats: {
    readonly windowDays: number;
    readonly completedSales: number;
    readonly rating: number | null;
    readonly reviewCount: number;
  };
  /** Satıcı çevrimiçi durumunu gizlediyse null. */
  readonly presence: PresenceState | null;
  /** Etkin abonelikli mağaza; yoksa null. */
  readonly store?: { readonly slug: string; readonly name: string } | null;
}

/** `GET /v1/stores/:slug`: etkin aboneliği olan kurumsal mağaza. */
export interface PublicStore {
  readonly slug: string;
  readonly name: string;
  readonly about: string | null;
  readonly city: string | null;
  readonly logoUrl: string | null;
  readonly coverUrl: string | null;
  readonly sellerId: string;
  readonly categories: readonly string[];
  readonly since: string;
}

/** Kayıtlı aramanın süzgeçleri (API şeması, ADR-0020): konum ve sayfa kaydedilmez. */
export interface SavedFilters {
  readonly q?: string;
  readonly placeId?: string;
  /** Haritada çizilen alan (ADR-0142): web'de çizilir, uygulama henüz göstermez. */
  readonly drawn?: string;
  readonly priceMin?: number;
  readonly priceMax?: number;
  readonly safePay?: true;
  readonly business?: boolean;
  readonly photos?: true;
  readonly sort?: 'recommended' | 'newest' | 'popular' | 'priceAsc' | 'priceDesc';
  readonly attributes?: Readonly<
    Record<
      string,
      { readonly values?: readonly string[]; readonly min?: number; readonly max?: number }
    >
  >;
}

/** `GET /v1/me/saved-searches` öğesi. */
export interface SavedSearch {
  readonly id: string;
  readonly name: string;
  readonly categoryId: string | null;
  /** Kategori kapatıldıysa null. */
  readonly category: { readonly id: string; readonly name: string; readonly slug: string } | null;
  readonly filters: SavedFilters;
  readonly notify: boolean;
  readonly createdAt: string;
}
