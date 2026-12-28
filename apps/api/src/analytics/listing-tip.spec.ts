import { describe, expect, it } from 'vitest';
import { listingTip } from './listing-tip.js';

const base = { status: 'ACTIVE', photos: 5, views: 20, conversations: 0, orders: 0 } as const;

describe('listingTip', () => {
  it('az fotoğraf her şeyden önce gelir', () => {
    expect(listingTip({ ...base, photos: 2, views: 500, conversations: 3 })).toBe('PHOTOS');
  });

  it('çok görülüp mesaj almayan ilanın fiyatı, az görülenin görünürlüğü önerilir', () => {
    expect(listingTip({ ...base, views: 50 })).toBe('PRICE');
    expect(listingTip({ ...base, views: 9 })).toBe('PROMOTE');
    expect(listingTip(base)).toBeNull();
  });

  it('ilgi gören ya da yayında olmayan ilana öneri yok', () => {
    expect(listingTip({ ...base, views: 90, conversations: 1 })).toBeNull();
    expect(listingTip({ ...base, views: 2, orders: 1 })).toBeNull();
    expect(listingTip({ ...base, status: 'SOLD', photos: 0 })).toBeNull();
  });
});
