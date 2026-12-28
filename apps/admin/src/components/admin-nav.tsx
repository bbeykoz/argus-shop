'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, usePathname } from '../i18n/navigation';
import { NavIcon, type NavIconName } from './nav-icon';

export interface AdminNavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: NavIconName;
}

export interface AdminNavGroup {
  readonly key: string;
  readonly label: string;
  readonly items: readonly AdminNavItem[];
}

/**
 * Panel menüsü (vitrin 3): başlıklı ve simgeli. Geniş ekranda solda sabit durur ve kendi içinde
 * kayar; telefonda düğmeyle açılır, bölüm seçilince kapanır.
 */
export function AdminNav({
  home,
  groups,
}: {
  readonly home: AdminNavItem;
  readonly groups: readonly AdminNavGroup[];
}) {
  const t = useTranslations('admin.nav');
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const id = useId();
  const menu = useRef<HTMLElement>(null);

  // Alttaki bir bölüm açıkken menü onu gösterecek kadar kayar; sayfanın kendisi kaymaz.
  useEffect(() => {
    const nav = menu.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current]');
    if (!nav || !active) return;
    const [box, item] = [nav.getBoundingClientRect(), active.getBoundingClientRect()];
    if (item.top < box.top || item.bottom > box.bottom) {
      nav.scrollTop += item.top - box.top - (box.height - item.height) / 2;
    }
  }, [pathname]);

  const link = ({ href, label, icon }: AdminNavItem) => {
    // Özet yalnızca kendi adresinde, bölümler alt sayfalarında da etkindir.
    const active = pathname === href || (href !== home.href && pathname.startsWith(`${href}/`));
    return (
      <Link
        href={href}
        aria-current={active ? 'page' : undefined}
        onClick={() => setOpen(false)}
        className={cn(
          'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring',
          active
            ? 'bg-primary text-primary-foreground'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        )}
      >
        <NavIcon name={icon} className="size-4.5" />
        {label}
      </Link>
    );
  };

  return (
    <div className="shrink-0 lg:w-60">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex w-full items-center gap-2.5 rounded-xl border border-border bg-card px-4 py-3 text-sm font-semibold lg:hidden"
        data-testid="admin-menu-toggle"
      >
        <NavIcon name="catalog" />
        {t('menu')}
      </button>
      <nav
        ref={menu}
        id={id}
        aria-label={t('label')}
        className={cn(
          'flex-col gap-5 rounded-xl border border-border bg-card p-3 max-lg:mt-2 lg:sticky lg:top-4 lg:flex lg:max-h-[calc(100dvh-2rem)] lg:overflow-y-auto',
          open ? 'flex' : 'hidden',
        )}
        data-testid="admin-menu"
      >
        {link(home)}
        {groups.map((group) => (
          <section key={group.key} aria-labelledby={`${id}-${group.key}`}>
            <h2
              id={`${id}-${group.key}`}
              className="px-2.5 pb-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground"
            >
              {group.label}
            </h2>
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => (
                <li key={item.href}>{link(item)}</li>
              ))}
            </ul>
          </section>
        ))}
      </nav>
    </div>
  );
}
