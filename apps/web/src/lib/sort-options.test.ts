import { describe, expect, it } from 'vitest';
import type { SearchState } from './search-url';
import { sortOptions, withSort } from './sort-options';

const state = (patch: Partial<SearchState> = {}): SearchState => ({ attributes: {}, ...patch });

describe('sıralama seçenekleri', () => {
  it('varsayılan başta; mağazada çok satan, yer seçiliyken en yakın', () => {
    expect(sortOptions(state())).toEqual(['newest', 'popular', 'priceAsc', 'priceDesc']);
    expect(sortOptions(state({ q: 'mont' }))[0]).toBe('recommended');
    expect(sortOptions(state({ store: true, placeId: 'x' }))).toEqual([
      'newest',
      'popular',
      'bestselling',
      'priceAsc',
      'priceDesc',
      'nearest',
    ]);
  });

  it('adresteki başka sıra da seçili görünür', () => {
    expect(sortOptions(state({ sort: 'fastest' })).at(-1)).toBe('fastest');
  });

  it('seçim ilk sayfaya döner; varsayılan adrese yazılmaz', () => {
    expect(withSort(state({ page: 3 }), 'priceAsc')).toEqual({ attributes: {}, sort: 'priceAsc' });
    expect(withSort(state({ sort: 'priceAsc', page: 2 }), 'newest')).toEqual({ attributes: {} });
    expect(withSort(state({ q: 'mont' }), 'newest')).toMatchObject({ sort: 'newest' });
  });
});
