import { describe, expect, it } from 'vitest';
import type { NotificationView } from '@argus/types';
import { mergeNotifications, notificationHref } from './notifications';

const view = (id: string, createdAt: string): NotificationView => ({
  id,
  type: 'priceDrop',
  category: 'priceDrops',
  values: { count: 1 },
  amount: null,
  target: { page: 'accountFavorites' },
  readAt: null,
  createdAt,
});

describe('notificationHref', () => {
  it('sohbet, hesap sayfaları ve bilinmeyen sayfa', () => {
    expect(notificationHref({ page: 'conversation', params: { id: 'tr_1' } })).toEqual({
      pathname: '/messages/[id]',
      params: { id: 'tr_1' },
    });
    expect(
      notificationHref({ page: 'listing', params: { slug: 'bot-1' }, hash: 'tab-questions' }),
    ).toEqual({ pathname: '/listing/[slug]', params: { slug: 'bot-1' }, hash: 'tab-questions' });
    expect(notificationHref({ page: 'accountFavorites' })).toBe('/account/favorites');
    expect(notificationHref({ page: 'order', params: { id: 'tr_2' } })).toEqual({
      pathname: '/account/orders/[id]',
      params: { id: 'tr_2' },
    });
    expect(notificationHref({ page: 'accountWallet' })).toBe('/account/wallet');
    expect(notificationHref({ page: 'accountCoupons' })).toBe('/account/coupons');
    expect(notificationHref({ page: 'accountSupportTicket', params: { id: 'tr_3' } })).toEqual({
      pathname: '/account/support/[id]',
      params: { id: 'tr_3' },
    });
    expect(notificationHref({ page: 'accountSavedSearches' })).toBe('/account/saved-searches');
    expect(notificationHref({ page: 'accountGarage' })).toBe('/account/garage');
    expect(notificationHref({ page: 'accountViewings' })).toBe('/account/viewings');
    expect(notificationHref({ page: 'accountBuyRequests' })).toBe('/account/wanted');
    expect(notificationHref({ page: 'board', params: { token: 'abc' } })).toEqual({
      pathname: '/choose-together/[token]',
      params: { token: 'abc' },
    });
    expect(notificationHref({ page: 'accountSecurity' })).toBe('/account/security');
    expect(notificationHref({ page: 'nope' })).toBe('/account');
  });
});

describe('mergeNotifications', () => {
  it('kimliğe göre tekil, yeniden eskiye', () => {
    const a = view('tr_a', '2026-12-09T10:00:00Z');
    const b = view('tr_b', '2026-12-09T11:00:00Z');
    const c = view('tr_c', '2026-12-09T09:00:00Z');
    expect(mergeNotifications([a, c], [b, { ...a, readAt: 'x' }]).map((n) => n.id)).toEqual([
      'tr_b',
      'tr_a',
      'tr_c',
    ]);
    expect(mergeNotifications([a], [{ ...a, readAt: 'x' }])[0]!.readAt).toBe('x');
  });
});
