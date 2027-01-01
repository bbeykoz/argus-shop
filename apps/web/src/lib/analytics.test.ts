import { describe, expect, it } from 'vitest';
import { searchedQuery, viewedListing } from './analytics';

const ID = '0193a000-0000-7000-8000-000000000001';

describe('görüntüleme bildirimi', () => {
  it('yalnızca tek alanlı, geçerli ilan kimliği', () => {
    expect(viewedListing({ listingId: ID })).toBe(ID);
    expect(viewedListing({ listingId: ID, userId: 'x' })).toBeNull();
    expect(viewedListing({ listingId: 'abc' })).toBeNull();
    expect(viewedListing(null)).toBeNull();
    expect(viewedListing('x')).toBeNull();
  });

  it('arama bildirimi: yalnızca aranan metin, kırpılmış', () => {
    expect(searchedQuery({ q: ' kışlık mont ' })).toEqual({ q: 'kışlık mont' });
    expect(searchedQuery({ q: '  ' })).toBeNull();
    expect(searchedQuery({ q: 'a'.repeat(201) })).toBeNull();
    expect(searchedQuery({ q: 'mont', user: 'x' })).toBeNull();
    expect(searchedQuery({ q: 5 })).toBeNull();
    expect(searchedQuery(null)).toBeNull();
  });
});
