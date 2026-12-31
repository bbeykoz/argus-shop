import type { SearchState } from './search-url';

/** Kelime kelime aramada en kısa kelime ("ve", "2+1" gibi parçalar tek başına anlam taşımaz). */
const MIN_WORD = 4;
/** Boş sonuçta denenen en çok kelime. */
const MAX_WORDS = 3;

const plain = (state: SearchState, q?: string): SearchState => ({
  ...(q ? { q } : {}),
  ...(state.categoryId ? { categoryId: state.categoryId } : {}),
  ...(state.store ? { store: true as const } : {}),
  attributes: {},
});

const filtered = ({ attributes, ...state }: SearchState): boolean =>
  Object.keys(attributes).length > 0 ||
  Object.entries(state).some(
    ([key, value]) =>
      !['q', 'categoryId', 'store', 'sort', 'page', 'view', 'tab', 'interpret'].includes(key) &&
      value !== undefined,
  );

/**
 * Sonuçsuz aramanın gevşetilmiş hâlleri (göze çarpanlar 7), denenme sırasıyla: önce aynı arama
 * süzgeçsiz, sonra yazılan kelimeler tek tek (uzun olan önce; ayırt eden kelime çoğunlukla odur).
 * Kategori ve mağaza görünümü kalır. Fotoğrafla aramanın gevşetilmişi yoktur.
 */
export function looserSearches(state: SearchState): readonly SearchState[] {
  if (state.like) return [];
  const words = [
    ...new Set((state.q ?? '').split(/\s+/).filter((word) => word.length >= MIN_WORD)),
  ];
  const parts =
    (state.q ?? '').trim().split(/\s+/).length > 1
      ? words.toSorted((a, b) => b.length - a.length).slice(0, MAX_WORDS)
      : [];
  return [
    ...(filtered(state) ? [plain(state, state.q)] : []),
    ...parts.map((word) => plain(state, word)),
  ];
}
