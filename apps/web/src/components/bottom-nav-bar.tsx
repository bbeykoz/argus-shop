'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { Link, usePathname } from '../i18n/navigation';
import { activeBottomNav, type BottomNavItem } from '../lib/bottom-nav';

const ICONS: Readonly<Record<BottomNavItem, readonly string[]>> = {
  home: ['M3 11l9-7 9 7', 'M5 9.5V20h14V9.5', 'M10 20v-6h4v6'],
  search: ['M4 11a7 7 0 1 0 14 0 7 7 0 0 0-14 0', 'M20 20l-4-4'],
  post: ['M12 5v14', 'M5 12h14'],
  messages: ['M4 5h16v11H9.5L5 20v-4H4z', 'M8 9.5h8', 'M8 12.5h5'],
  account: ['M8 8a4 4 0 1 0 8 0 4 4 0 0 0-8 0', 'M4.5 20c.8-4 3.8-6 7.5-6s6.7 2 7.5 6'],
};
const HREFS = {
  home: '/',
  search: '/search',
  post: '/post-listing',
  messages: '/messages',
  account: '/account',
} as const;

const ITEM =
  'relative flex w-full flex-col items-center gap-0.5 rounded-lg px-1 pb-1.5 pt-2 text-[0.6875rem] font-semibold leading-tight focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring';

function Icon({ name, className }: { readonly name: BottomNavItem; readonly className?: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className={cn('size-6', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'post' ? 2.5 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {ICONS[name].map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/**
 * Telefonda ekranın altındaki sabit menü (göze çarpanlar 1): ana sayfa, arama, ortada yükselen
 * "İlan ver", mesajlar ve hesap. İlan ve sepet sayfalarında yerini işlem çubuğu alır; klavye
 * açıkken gizlenir (`globals.css`, `.bottom-nav`).
 */
export function BottomNavBar({
  signedIn,
  unread,
  publishClosed,
}: {
  readonly signedIn: boolean;
  readonly unread: number;
  /** Yaptırım altındaki hesap ilan veremez; nedeni sayfa üstündeki bantta yazar. */
  readonly publishClosed: boolean;
}) {
  const t = useTranslations('web.nav');
  const tStanding = useTranslations('web.standing');
  const active = activeBottomNav(usePathname());

  const link = (item: Exclude<BottomNavItem, 'post'>, text: string, extra?: ReactNode) => (
    <li className="flex min-w-0 flex-1">
      <Link
        href={item === 'account' && !signedIn ? '/login' : HREFS[item]}
        prefetch={false}
        aria-current={active === item ? 'page' : undefined}
        className={cn(ITEM, active === item ? 'text-primary' : 'text-foreground/85')}
        data-testid={`bottom-nav-${item}`}
      >
        <Icon name={item} />
        <span className="max-w-full truncate">{text}</span>
        {extra}
      </Link>
    </li>
  );

  const unreadBadge =
    unread > 0 ? (
      <span className="absolute left-1/2 top-1 ml-1.5 min-w-4 rounded-full bg-danger px-1 text-center text-[0.625rem] font-bold leading-4 text-danger-foreground">
        <span aria-hidden>{unread > 99 ? '99+' : unread}</span>
        <span className="sr-only">{t('unread', { count: unread })}</span>
      </span>
    ) : null;
  const links = {
    home: link('home', t('bottom.home')),
    search: link('search', t('bottom.search')),
    messages: link('messages', t('messages'), unreadBadge),
    account: link('account', signedIn ? t('bottom.account') : t('login')),
  };

  const postFace = (
    <>
      <span className="-mt-5 grid size-12 place-items-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/40 ring-4 ring-card-solid">
        <Icon name="post" />
      </span>
      <span className="max-w-full truncate">{t('postListingShort')}</span>
    </>
  );

  return (
    <nav
      aria-label={t('bottom.label')}
      className="bottom-nav fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card-solid shadow-[0_-8px_24px_rgb(0_0_0/0.3)] md:hidden print:hidden"
      data-testid="bottom-nav"
    >
      <ul className="mx-auto flex max-w-md items-end px-1">
        {links.home}
        {links.search}
        <li className="flex min-w-0 flex-1">
          {publishClosed ? (
            <button
              type="button"
              disabled
              title={tStanding('postListingClosed')}
              className={cn(ITEM, 'opacity-50')}
              data-testid="bottom-nav-post"
            >
              {postFace}
            </button>
          ) : (
            <Link
              href={HREFS.post}
              prefetch={false}
              aria-current={active === 'post' ? 'page' : undefined}
              className={ITEM}
              data-testid="bottom-nav-post"
            >
              {postFace}
            </Link>
          )}
        </li>
        {links.messages}
        {links.account}
      </ul>
    </nav>
  );
}
