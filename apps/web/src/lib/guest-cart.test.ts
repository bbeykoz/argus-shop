import { describe, expect, it } from 'vitest';
import { guestCartCookie, mergeNotice, parseMergeNotice } from './guest-cart';

const A = '0193a5b2-7c1e-7f00-8a00-000000000001';

describe('girişsiz sepet çerezi', () => {
  it('çerez: tarayıcı betiğine kapalı, boş sepette silinir', () => {
    expect(guestCartCookie([{ listingId: A, quantity: 1 }], true)).toMatchObject({
      name: '__Host-argus_cart',
      options: { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 30 * 24 * 60 * 60 },
    });
    expect(guestCartCookie([], false)).toMatchObject({
      name: 'argus_cart',
      value: '',
      options: { maxAge: 0 },
    });
  });

  it('giriş sonrası bilgisi: yalnızca üç sayı', () => {
    expect(parseMergeNotice(mergeNotice(3, 1, 2))).toEqual({ merged: 3, skipped: 1, full: 2 });
    expect(parseMergeNotice(mergeNotice(0, 0, 2))).toEqual({ merged: 0, skipped: 0, full: 2 });
    expect(parseMergeNotice('0.0.0')).toBeNull();
    expect(parseMergeNotice('1.1')).toBeNull();
    expect(parseMergeNotice('x.1.0')).toBeNull();
    expect(parseMergeNotice(undefined)).toBeNull();
  });
});
