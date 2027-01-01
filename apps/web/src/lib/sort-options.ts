import { defaultSort, type SearchState, type Sort } from './search-url';

/**
 * Sonuçların üstündeki sıralama seçenekleri; ilki seçim yapılmamış haldir ve adrese yazılmaz.
 * Çok satanlar yalnızca mağaza aramasında, en yakın yalnızca yer seçiliyken anlamlıdır. Adresten
 * gelen başka sıra (ör. oyunlarda en hızlı teslim) da listede görünür.
 */
export function sortOptions(state: SearchState): readonly Sort[] {
  const options: Sort[] = [
    ...(defaultSort(state) === 'recommended' ? (['recommended'] as const) : []),
    'newest',
    'popular',
    ...(state.store ? (['bestselling'] as const) : []),
    'priceAsc',
    'priceDesc',
    ...(state.placeId ? (['nearest'] as const) : []),
  ];
  return state.sort && !options.includes(state.sort) ? [...options, state.sort] : options;
}

/** Seçeneğin durumu: ilk sayfadan başlar, varsayılan sıra adreste durmaz. */
export function withSort(state: SearchState, sort: Sort): SearchState {
  const { page: _page, sort: _sort, ...rest } = state;
  return sort === sortOptions(rest)[0] ? rest : { ...rest, sort };
}
