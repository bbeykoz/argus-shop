'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '../i18n/navigation';

const ITEMS = [
  { href: '/account', key: 'profile' },
  { href: '/account/listings', key: 'listings' },
  { href: '/account/orders', key: 'orders' },
  { href: '/account/wallet', key: 'wallet' },
  { href: '/account/store', key: 'store' },
  { href: '/account/favorites', key: 'favorites' },
  { href: '/account/saved-searches', key: 'savedSearches' },
  { href: '/account/followed-stores', key: 'followedStores' },
  { href: '/account/notifications', key: 'notifications' },
  { href: '/account/phone', key: 'phone' },
  { href: '/account/security', key: 'security' },
  { href: '/account/verification', key: 'verification' },
  { href: '/account/support', key: 'support' },
  { href: '/account/penalties', key: 'penalties' },
  { href: '/account/privacy', key: 'privacy' },
] as const;

export function AccountNav() {
  const t = useTranslations('web.account');
  const pathname = usePathname();
  return (
    <nav aria-label={t('title')} className="flex gap-1 overflow-x-auto md:flex-col">
      {ITEMS.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium hover:bg-muted',
              active && 'bg-muted text-primary',
            )}
          >
            {t(`nav.${item.key}`)}
          </Link>
        );
      })}
    </nav>
  );
}
