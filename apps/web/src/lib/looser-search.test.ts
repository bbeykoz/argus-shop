import { describe, expect, it } from 'vitest';
import { looserSearches } from './looser-search';

describe('looserSearches', () => {
  it('süzgeç varsa önce süzgeçsiz arama; kategori ve mağaza görünümü kalır', () => {
    expect(
      looserSearches({
        q: 'clio',
        categoryId: 'c1',
        store: true,
        priceMax: 100,
        sort: 'priceAsc',
        page: 3,
        attributes: { fuel: { values: ['diesel'] } },
      }),
    ).toEqual([{ q: 'clio', categoryId: 'c1', store: true, attributes: {} }]);
  });

  it('birden çok kelimede kelimeler tek tek, uzun olan önce; kısa kelime denenmez', () => {
    expect(looserSearches({ q: 'kırmızı deri çanta ve', attributes: {} })).toEqual([
      { q: 'kırmızı', attributes: {} },
      { q: 'çanta', attributes: {} },
      { q: 'deri', attributes: {} },
    ]);
  });

  it('tek kelimelik süzgeçsiz aramanın ve fotoğrafla aramanın gevşetilmişi yoktur', () => {
    expect(looserSearches({ q: 'zzqqxx', attributes: {} })).toEqual([]);
    expect(looserSearches({ sort: 'newest', view: 'list', attributes: {} })).toEqual([]);
    expect(looserSearches({ like: 'x', safePay: true, attributes: {} })).toEqual([]);
  });
});
