import { worldById, worldOfCategoryKey } from '@argus/config';
import { decodeId } from '@argus/types';
import { cache } from 'react';
import {
  isUuid,
  type CategoryNode,
  type CategoryPage,
  type CategorySchema,
  type ListingCard,
  type OptionView,
  type OwnListing,
  type PlaceView,
  type PublicListing,
  type SearchResult,
} from '../lib/listing-api';
import type { PriceInsightView } from '../lib/price-insight';
import { otherListings } from '../lib/product-card';
import type { VariantEditorView } from '../lib/variants';
import { api } from './api';
import { cachedPublic, PUBLIC_TTL } from './public-cache';
import { currentUser } from './session';

/** Sayfa çiziminde kullanılan okumalar (istek başına bir kez). */

export const loadOwnListing = cache(async (id: string): Promise<OwnListing | null> => {
  if (!isUuid(id)) return null;
  const result = await api<OwnListing>(`/v1/me/listings/${id}`);
  return result.ok ? result.data : null;
});

/** Ürünün beden ve renk tablosu (ADR-0138); okunamazsa bölüm gösterilmez. */
export async function loadVariantEditor(id: string): Promise<VariantEditorView | null> {
  const result = await api<VariantEditorView>(`/v1/me/listings/${id}/variants`);
  return result.ok ? result.data : null;
}

export const loadCategoryTree = cache(async (): Promise<readonly CategoryNode[]> => {
  const result = await api<CategoryNode[]>('/v1/categories', { auth: false });
  return result.ok ? result.data : [];
});

export const loadCategorySchema = cache(async (id: string): Promise<CategorySchema | null> => {
  if (!isUuid(id)) return null;
  const result = await api<CategorySchema>(`/v1/categories/${id}/attributes`, { auth: false });
  return result.ok ? result.data : null;
});

/**
 * Seçimli alanın seçenekleri: bağımsız alanınki şemada, bağımlınınki üst değerle istenir. Liste
 * alınamazsa null (boş liste değildir).
 */
export async function loadAttributeOptions(
  categoryId: string,
  key: string,
  parent: string | null,
  schema: CategorySchema | null,
): Promise<readonly OptionView[] | null> {
  if (parent === null) return schema?.attributes.find((a) => a.key === key)?.options ?? null;
  return loadDependentOptions(categoryId, key, parent);
}

const loadDependentOptions = cache(
  async (
    categoryId: string,
    key: string,
    parent: string,
  ): Promise<readonly OptionView[] | null> => {
    const result = await cachedPublic<OptionView[]>(
      `/v1/categories/${categoryId}/attributes/${key}/options?parent=${encodeURIComponent(parent)}`,
      PUBLIC_TTL.options,
    );
    return result.ok ? result.data : null;
  },
);

export const loadPlaces = cache(async (parent?: string): Promise<readonly PlaceView[]> => {
  if (parent !== undefined && !isUuid(parent)) return [];
  const query = parent ? `?parent=${parent}` : '';
  const result = await cachedPublic<PlaceView[]>(`/v1/places${query}`, PUBLIC_TTL.places);
  return result.ok ? result.data : [];
});

/** Herkese açık ilan (bulunulan marketin); yoksa veya yayında değilse null. */
export const loadPublicListing = cache(async (id: string): Promise<PublicListing | null> => {
  if (!isUuid(id)) return null;
  const result = await api<PublicListing>(`/v1/listings/${id}`, { auth: false });
  return result.ok ? result.data : null;
});

export const loadSimilar = cache(async (id: string): Promise<readonly ListingCard[]> => {
  if (!isUuid(id)) return [];
  const result = await api<ListingCard[]>(`/v1/listings/${id}/similar`, { auth: false });
  return result.ok ? result.data : [];
});

/** "Bu fiyat iyi mi?" (rakip 1): benzer ilan azsa ya da hesaplanamazsa null. */
export const loadPriceInsight = cache(async (id: string): Promise<PriceInsightView | null> => {
  if (!isUuid(id)) return null;
  const result = await cachedPublic<{ insight: PriceInsightView | null }>(
    `/v1/search/price-insight/${id}`,
    PUBLIC_TTL.options,
  );
  return result.ok ? result.data.insight : null;
});

/** Oyun ilanının benzerleri (giydirme e3): aynı tür ve oyun, arama kartlarıyla. */
export const loadSimilarGame = cache(
  async (
    categoryId: string,
    rootId: string,
    game: string | null,
    exceptId: string,
  ): Promise<readonly ListingCard[]> => {
    const filter = game ? `&a.game=${encodeURIComponent(game)}` : '';
    // Aynı oyun ve tür azsa oyunun öbür türleri, o da azsa türün öbür oyunları tamamlar.
    const scopes = game
      ? [`${categoryId}${filter}`, `${rootId}${filter}`, categoryId]
      : [categoryId, rootId];
    const search = async (scope: string) => {
      const result = await api<SearchResult>(
        `/v1/search?category=${scope}&size=${SELLER_OTHERS + 1}`,
        { auth: false },
      );
      return result.ok ? result.data.items : [];
    };
    const [closest, ...wider] = scopes;
    const cards = [...(await search(closest!))];
    if (cards.length <= SELLER_OTHERS) {
      cards.push(...(await Promise.all(wider.map(search))).flat());
    }
    const unique = new Map(cards.map((card) => [card.id, card]));
    return otherListings([...unique.values()], exceptId, SELLER_OTHERS);
  },
);

/** Ürün sayfasındaki "Satıcının diğer ürünleri" en fazla bu kadar kart. */
const SELLER_OTHERS = 8;

/**
 * Satıcının diğer ürünleri; bulunulan ilan hariç. Önce aynı kök kategoriden, yer kalırsa aynı
 * dünyanın öbür köklerinden: elbisenin altında araba ya da daire çıkmaz.
 */
export const loadSellerListings = cache(
  async (
    sellerId: string,
    exceptId: string,
    root: { readonly id: string; readonly key: string },
  ): Promise<readonly ListingCard[]> => {
    // Satıcı kimliği genel kimliktir (`tr_…`), UUID değil.
    if (!decodeId(sellerId)) return [];
    const search = async (category: string) => {
      const result = await api<{ items: ListingCard[] }>(
        `/v1/search?seller=${sellerId}&category=${category}&size=${SELLER_OTHERS + 1}`,
        { auth: false },
      );
      return result.ok ? result.data.items : [];
    };
    const own = otherListings(await search(root.id), exceptId, SELLER_OTHERS);
    if (own.length === SELLER_OTHERS) return own;
    const world = worldById(worldOfCategoryKey(root.key) ?? '');
    const siblings = (await loadCategoryTree()).filter(
      (node) => node.key !== root.key && world?.rootKeys.includes(node.key),
    );
    const rest = (await Promise.all(siblings.map((node) => search(node.id)))).flat();
    return otherListings([...own, ...rest], exceptId, SELLER_OTHERS);
  },
);

const SLUG = /^[a-z0-9-]{1,120}$/;

export const loadCategoryPage = cache(async (slug: string): Promise<CategoryPage | null> => {
  if (!SLUG.test(slug)) return null;
  const result = await api<CategoryPage>(`/v1/categories/slug/${slug}`, { auth: false });
  return result.ok ? result.data : null;
});

/** Kişinin ilana yazdığı not (ADR-0146); favorisinde değilse ya da okunamazsa null. */
export async function loadListingNote(id: string): Promise<string | null> {
  if (!isUuid(id)) return null;
  const result = await api<{ note: string | null }>(`/v1/me/favorites/${id}`);
  return result.ok ? result.data.note : null;
}

/** Kalp düğmeleri: girişliyse verilen ilanlardan favoride olanlar. */
export async function loadFavoriteIds(ids: readonly string[]): Promise<ReadonlySet<string>> {
  const valid = ids.filter(isUuid).slice(0, 50);
  if (valid.length === 0 || !(await currentUser())) return new Set();
  const result = await api<{ ids: string[] }>(`/v1/me/favorites/ids?ids=${valid.join(',')}`);
  return new Set(result.ok ? result.data.ids : []);
}
