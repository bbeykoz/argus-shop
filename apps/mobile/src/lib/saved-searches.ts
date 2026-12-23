import type { SavedFilters, SavedSearch } from './api/profile-types';
import type { SearchFilters } from './search';

/** Ad alanının üst sınırı (API ile aynı). */
export const SAVED_SEARCH_NAME_MAX = 80;

/**
 * Arama ekranının süzgeçlerinden kayıt gövdesi. Cihaz konumu kaydedilmez (yakınlık kayıtlı
 * aramada anlamsız, ADR-0020); il/ilçe kalır. Alan süzgeçleri yalnızca kategoriyle anlamlı.
 */
export function savedSearchBody(
  name: string,
  filters: SearchFilters,
): { name: string; categoryId: string | null; filters: SavedFilters } {
  const sort = filters.sort && filters.sort !== 'nearest' ? filters.sort : undefined;
  const attributes =
    filters.category && filters.attributes && Object.keys(filters.attributes).length > 0
      ? filters.attributes
      : undefined;
  return {
    name: name.trim().slice(0, SAVED_SEARCH_NAME_MAX),
    categoryId: filters.category?.id ?? null,
    filters: {
      ...(filters.q ? { q: filters.q } : {}),
      ...(!filters.near && filters.place ? { placeId: filters.place.id } : {}),
      ...(filters.priceMin !== undefined ? { priceMin: filters.priceMin } : {}),
      ...(filters.priceMax !== undefined ? { priceMax: filters.priceMax } : {}),
      ...(filters.safePay ? { safePay: true as const } : {}),
      ...(filters.photos ? { photos: true as const } : {}),
      ...(filters.business ? { business: true } : {}),
      ...(sort ? { sort } : {}),
      ...(attributes ? { attributes } : {}),
    },
  };
}

/** Önerilen ad: aranan kelime, yoksa kategori adı. */
export function suggestedSearchName(filters: SearchFilters): string {
  return (filters.q ?? filters.category?.name ?? '').slice(0, SAVED_SEARCH_NAME_MAX);
}

/**
 * Kayıtlı aramadan arama ekranının süzgeçleri. Kategori kapatıldıysa kategori ve alan
 * süzgeçleri düşer. İl/ilçe adı ayrıca çözülür (`placeName`).
 */
export function filtersFromSaved(saved: SavedSearch, placeName?: string | null): SearchFilters {
  const { filters } = saved;
  const category = saved.category ? { id: saved.category.id, name: saved.category.name } : null;
  return {
    ...(filters.q ? { q: filters.q } : {}),
    ...(category ? { category } : {}),
    ...(category && filters.attributes ? { attributes: filters.attributes } : {}),
    ...(filters.placeId ? { place: { id: filters.placeId, name: placeName ?? '' } } : {}),
    ...(filters.priceMin !== undefined ? { priceMin: filters.priceMin } : {}),
    ...(filters.priceMax !== undefined ? { priceMax: filters.priceMax } : {}),
    ...(filters.safePay ? { safePay: true } : {}),
    ...(filters.photos ? { photos: true } : {}),
    ...(filters.business ? { business: true } : {}),
    ...(filters.sort ? { sort: filters.sort } : {}),
  };
}
