/** Hesap bölümleri (görsel 3): menüde ve hesap özetinde aynı sıra, simge ve renk. */
export const ACCOUNT_GROUPS = [
  {
    key: 'shopping',
    items: [
      { href: '/account/orders', key: 'orders', icon: 'shopping-bag', tint: '#c2410c' },
      { href: '/account/addresses', key: 'addresses', icon: 'map', tint: '#0e7490' },
      { href: '/account/coupons', key: 'coupons', icon: 'ticket', tint: '#b91c1c' },
      { href: '/account/favorites', key: 'favorites', icon: 'heart', tint: '#db2777' },
      { href: '/account/saved-searches', key: 'savedSearches', icon: 'search', tint: '#0369a1' },
      { href: '/account/followed-stores', key: 'followedStores', icon: 'store', tint: '#0f766e' },
      { href: '/account/viewings', key: 'viewings', icon: 'calendar', tint: '#2563eb' },
      { href: '/account/wanted', key: 'buyRequests', icon: 'megaphone', tint: '#7c3aed' },
    ],
  },
  {
    key: 'selling',
    items: [
      { href: '/account/listings', key: 'listings', icon: 'tag', tint: '#2563eb' },
      { href: '/account/sales', key: 'sales', icon: 'trophy', tint: '#0f766e' },
      { href: '/account/garage', key: 'garage', icon: 'car', tint: '#c2410c' },
      { href: '/account/store', key: 'store', icon: 'megaphone', tint: '#9333ea' },
      { href: '/account/wallet', key: 'wallet', icon: 'coins', tint: '#15803d' },
    ],
  },
  {
    key: 'settings',
    items: [
      { href: '/account', key: 'profile', icon: 'user', tint: '#475569' },
      { href: '/account/notifications', key: 'notifications', icon: 'mail', tint: '#b45309' },
      { href: '/account/phone', key: 'phone', icon: 'phone', tint: '#0e7490' },
      { href: '/account/security', key: 'security', icon: 'key', tint: '#dc2626' },
      { href: '/account/verification', key: 'verification', icon: 'shield', tint: '#15803d' },
      { href: '/account/privacy', key: 'privacy', icon: 'gear', tint: '#475569' },
    ],
  },
  {
    key: 'help',
    items: [
      { href: '/account/support', key: 'support', icon: 'wrench', tint: '#0369a1' },
      { href: '/account/penalties', key: 'penalties', icon: 'alert', tint: '#be123c' },
    ],
  },
] as const;

export type AccountItem = (typeof ACCOUNT_GROUPS)[number]['items'][number];

export const ACCOUNT_ITEMS: readonly AccountItem[] = ACCOUNT_GROUPS.flatMap(
  (group): readonly AccountItem[] => group.items,
);

/** Açık sayfanın bölümü: alt sayfada (sipariş ayrıntısı) en uzun uyan adres. */
export function accountItem(pathname: string): AccountItem | null {
  return (
    ACCOUNT_ITEMS.filter(
      ({ href }) => pathname === href || (href !== '/account' && pathname.startsWith(`${href}/`)),
    ).toSorted((a, b) => b.href.length - a.href.length)[0] ?? null
  );
}
