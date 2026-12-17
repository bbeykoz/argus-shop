import { describe, expect, it } from 'vitest';
import { viewedListing } from './analytics';

const ID = '0193a000-0000-7000-8000-000000000001';

describe('görüntüleme bildirimi', () => {
  it('yalnızca tek alanlı, geçerli ilan kimliği', () => {
    expect(viewedListing({ listingId: ID })).toBe(ID);
    expect(viewedListing({ listingId: ID, userId: 'x' })).toBeNull();
    expect(viewedListing({ listingId: 'abc' })).toBeNull();
    expect(viewedListing(null)).toBeNull();
    expect(viewedListing('x')).toBeNull();
  });
});
