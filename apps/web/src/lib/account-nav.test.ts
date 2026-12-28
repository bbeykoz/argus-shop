import { describe, expect, it } from 'vitest';
import { ACCOUNT_ITEMS, accountItem } from './account-nav';

describe('accountItem', () => {
  it('sayfanın bölümünü verir; ayrıntı sayfası listesinin bölümündedir', () => {
    expect(accountItem('/account')?.key).toBe('profile');
    expect(accountItem('/account/orders')?.key).toBe('orders');
    expect(accountItem('/account/orders/[id]')?.key).toBe('orders');
    expect(accountItem('/account/store')?.key).toBe('store');
    expect(accountItem('/account/store/coupons')?.key).toBe('store');
    expect(accountItem('/messages')).toBeNull();
  });

  it('bölümler tekildir', () => {
    expect(new Set(ACCOUNT_ITEMS.map((item) => item.href)).size).toBe(ACCOUNT_ITEMS.length);
  });
});
