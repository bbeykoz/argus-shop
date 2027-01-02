import type { NotificationTarget, NotificationView } from '@argus/types';

export type { NotificationView };

export interface NotificationPage {
  readonly items: readonly NotificationView[];
  readonly nextBefore: string | null;
  readonly unread: number;
}

export const NOTIFICATION_CHANNELS = ['inApp', 'email', 'sms', 'push'] as const;
export type Channel = (typeof NOTIFICATION_CHANNELS)[number];

export interface PreferenceMatrix {
  readonly categories: readonly {
    readonly category: string;
    readonly channels: readonly {
      readonly channel: Channel;
      readonly enabled: boolean;
      readonly locked: boolean;
    }[];
  }[];
  readonly quietHours: { readonly start: string; readonly end: string };
  readonly smsDailyLimit: number;
  readonly emailVerified: boolean;
  readonly phoneVerified: boolean;
  readonly pushDevices: number;
}

/** Bildirimin bağlantısı (yerelleştirilmiş yol, next-intl `href`). Bilinmeyen sayfa: hesabım. */
export function notificationHref(target: NotificationTarget) {
  switch (target.page) {
    case 'conversation':
      return { pathname: '/messages/[id]' as const, params: { id: target.params?.id ?? '' } };
    case 'listing':
      return {
        pathname: '/listing/[slug]' as const,
        params: { slug: target.params?.slug ?? '' },
        ...(target.hash ? { hash: target.hash } : {}),
      };
    case 'editListing':
      return { pathname: '/post-listing/[id]' as const, params: { id: target.params?.id ?? '' } };
    case 'accountListings':
      return '/account/listings' as const;
    case 'accountFavorites':
      return '/account/favorites' as const;
    case 'accountSavedSearches':
      return '/account/saved-searches' as const;
    case 'board':
      return {
        pathname: '/choose-together/[token]' as const,
        params: { token: target.params?.token ?? '' },
      };
    case 'accountGarage':
      return '/account/garage' as const;
    case 'accountViewings':
      return '/account/viewings' as const;
    case 'accountBuyRequests':
      return '/account/wanted' as const;
    case 'accountSecurity':
      return '/account/security' as const;
    case 'order':
      return { pathname: '/account/orders/[id]' as const, params: { id: target.params?.id ?? '' } };
    case 'accountWallet':
      return '/account/wallet' as const;
    case 'accountCoupons':
      return '/account/coupons' as const;
    case 'accountSupportTicket':
      return {
        pathname: '/account/support/[id]' as const,
        params: { id: target.params?.id ?? '' },
      };
    default:
      return '/account' as const;
  }
}

/** Yeni sayfayı ekler; aynı kimlik iki kez görünmez, sıra yeniden eskiye. */
export function mergeNotifications(
  current: readonly NotificationView[],
  incoming: readonly NotificationView[],
): NotificationView[] {
  const byId = new Map(current.map((n) => [n.id, n]));
  for (const item of incoming) byId.set(item.id, item);
  return [...byId.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}
