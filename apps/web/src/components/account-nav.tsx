'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { Link, usePathname } from '../i18n/navigation';
import { ACCOUNT_GROUPS, accountItem } from '../lib/account-nav';
import { CategoryIcon } from './world/category-icon';

/**
 * Hesap menüsü (görsel 3): bölümler gruplanmış ve simgeli. Telefonda kapalı gelir, açık bölümün
 * adına dokununca açılır.
 */
export function AccountNav() {
  const t = useTranslations('web.account');
  const pathname = usePathname();
  const active = accountItem(pathname);
  const menu = useRef<HTMLDetailsElement>(null);
  // Bölüm seçilince telefondaki menü kapanır.
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [pathname]);
  const groups = (
    <div className="flex flex-col gap-5">
      {ACCOUNT_GROUPS.map((group) => (
        <div key={group.key} className="flex flex-col gap-1">
          <p className="px-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
            {t(`groups.${group.key}`)}
          </p>
          <ul className="flex flex-col">
            {group.items.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={item === active ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm font-medium hover:bg-muted',
                    item === active && 'bg-muted font-bold text-primary',
                  )}
                >
                  <CategoryIcon
                    icon={item.icon}
                    tint={item.tint}
                    className="size-7 rounded-lg shadow-none"
                  />
                  {t(`nav.${item.key}`)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
  return (
    <>
      <nav aria-label={t('title')} className="hidden md:block" data-testid="account-nav">
        {groups}
      </nav>
      <details
        ref={menu}
        className="group rounded-xl border border-border bg-card md:hidden"
        data-testid="account-menu"
      >
        <summary className="flex cursor-pointer list-none items-center gap-3 p-3 font-semibold [&::-webkit-details-marker]:hidden">
          {active ? (
            <CategoryIcon icon={active.icon} tint={active.tint} className="size-8 rounded-lg" />
          ) : null}
          <span className="flex-1">{active ? t(`nav.${active.key}`) : t('title')}</span>
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            width={18}
            height={18}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="transition-transform group-open:rotate-180 motion-reduce:transition-none"
          >
            <path d="M5 8l5 5 5-5" />
          </svg>
        </summary>
        <nav aria-label={t('title')} className="border-t border-border p-3">
          {groups}
        </nav>
      </details>
    </>
  );
}
