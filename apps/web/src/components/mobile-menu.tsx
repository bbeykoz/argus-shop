'use client';

import { WORLDS } from '@argus/config';
import { LOCALES, type Locale } from '@argus/types';
import { Avatar, Button, buttonVariants, cn } from '@argus/ui';
import { useParams } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ComponentProps, type CSSProperties } from 'react';
import { Link, usePathname } from '../i18n/navigation';
import { THEMES, themeCookie, type Theme } from '../lib/theme';
import { logoutAction } from '../server/actions/auth';
import { Glyph, WORLD_GLYPHS } from './world/glyph';

const PANEL_ID = 'site-menu';
const HEADING = 'text-xs font-semibold uppercase tracking-wide text-muted-foreground';
const CHOICE =
  'flex-1 rounded-lg border px-2 py-2 text-center text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring';
const choice = (selected: boolean) =>
  cn(CHOICE, selected ? 'border-primary bg-primary/15 font-semibold' : 'border-border');

const hasPopover = () => 'popover' in HTMLElement.prototype;
function closePanel(panel: HTMLElement | null) {
  if (hasPopover()) panel?.hidePopover();
  else panel?.removeAttribute('data-open');
}

/** Hesabın telefon menüsündeki sayfaları; tamamı hesap sayfasında. */
const ACCOUNT = [
  ['/account/listings', 'listings'],
  ['/account/orders', 'orders'],
  ['/account/favorites', 'favorites'],
] as const;

export interface MenuUser {
  readonly name: string;
  readonly avatarUrl: string | null;
}

/**
 * Telefon menüsü (giydirme son, ADR-0110): dünyalar, hesap, dil ve tema. Tarayıcının `popover`
 * özelliğiyle açılır: betik yüklenmeden çalışır, Esc ve dışarı dokunma kapatır, odak düğmeye döner.
 * Özelliği tanımayan tarayıcıda (iOS 16) aynı düğmeler `data-open` ile açıp kapatır.
 */
export function MobileMenu({
  user,
  unread,
  theme: initialTheme,
}: {
  readonly user: MenuUser | null;
  readonly unread: number;
  readonly theme: Theme;
}) {
  const t = useTranslations('web.nav');
  const tWorlds = useTranslations('web.worlds');
  const tAccount = useTranslations('web.account.nav');
  const tLanguage = useTranslations('common.language');
  const locale = useLocale() as Locale;
  const pathname = usePathname();
  const params = useParams();
  const panel = useRef<HTMLDivElement>(null);
  const [theme, setTheme] = useState(initialTheme);

  const hide = () => closePanel(panel.current);
  // Menü yerleşimde durur, sayfa değişince kendiliğinden kapanmaz. İlk çizimde dokunulmaz:
  // ziyaretçi menüyü betik yüklenmeden açmış olabilir.
  const shown = useRef(pathname);
  useEffect(() => {
    if (shown.current === pathname) return;
    shown.current = pathname;
    closePanel(panel.current);
  }, [pathname]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        popoverTarget={PANEL_ID}
        aria-haspopup="dialog"
        onClick={() => {
          if (!hasPopover()) panel.current?.toggleAttribute('data-open');
        }}
        className={buttonVariants({
          variant: 'ghost',
          size: 'sm',
          className: 'relative max-md:px-2',
        })}
        data-testid="menu-open"
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          width={20}
          height={20}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
        >
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
        <span className="sr-only">{t('menu')}</span>
        {unread > 0 ? (
          <span className="absolute right-0.5 top-0.5 size-2.5 rounded-full bg-danger">
            <span className="sr-only">{t('unread', { count: unread })}</span>
          </span>
        ) : null}
      </button>
      <div
        ref={panel}
        id={PANEL_ID}
        popover="auto"
        role="dialog"
        aria-label={t('menu')}
        className="site-menu"
        data-testid="menu-panel"
      >
        <div className="flex items-center justify-between gap-4">
          <p className="text-lg font-bold">{t('menu')}</p>
          <button
            type="button"
            popoverTarget={PANEL_ID}
            popoverTargetAction="hide"
            onClick={hide}
            aria-label={t('menuClose')}
            className="flex size-10 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            data-testid="menu-close"
          >
            <svg
              aria-hidden
              viewBox="0 0 20 20"
              width={18}
              height={18}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
            >
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>

        <nav aria-label={t('menuWorlds')}>
          <ul className="grid grid-cols-2 gap-2">
            {WORLDS.map((world) => (
              <li key={world.id}>
                <Link
                  href={{ pathname: '/explore/[world]', params: { world: world.slugs[locale] } }}
                  onClick={hide}
                  className="site-menu-world"
                  style={{ '--tint': world.tint } as CSSProperties}
                  data-testid={`menu-world-${world.id}`}
                >
                  <Glyph name={WORLD_GLYPHS[world.id]} className="size-6" />
                  <span className="hyphens-auto break-words">{tWorlds(`${world.id}.name`)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {user ? (
          <nav aria-label={t('account')}>
            <ul className="flex flex-col">
              <li>
                <MenuLink href="/account" onClick={hide} testId="menu-account">
                  <Avatar name={user.name} src={user.avatarUrl} size={28} decorative />
                  {t('account')}
                </MenuLink>
              </li>
              <li>
                <MenuLink href="/messages" onClick={hide} testId="menu-messages">
                  {t('messages')}
                  {unread > 0 ? (
                    <span
                      aria-hidden
                      className="ml-auto rounded-full bg-danger px-2 text-xs font-bold text-danger-foreground"
                    >
                      {unread}
                    </span>
                  ) : null}
                </MenuLink>
              </li>
              {ACCOUNT.map(([href, key]) => (
                <li key={href}>
                  <MenuLink href={href} onClick={hide} testId={`menu-${key}`}>
                    {tAccount(key)}
                  </MenuLink>
                </li>
              ))}
            </ul>
          </nav>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/login"
              onClick={hide}
              className={buttonVariants({
                variant: 'outline',
                className: 'border-primary/60 bg-transparent text-primary',
              })}
              data-testid="menu-login"
            >
              {t('login')}
            </Link>
            <Link
              href="/register"
              onClick={hide}
              className={buttonVariants()}
              data-testid="menu-register"
            >
              {t('register')}
            </Link>
          </div>
        )}

        <section aria-label={tLanguage('label')} className="flex flex-col gap-2">
          <p className={HEADING}>{tLanguage('label')}</p>
          <div className="flex gap-2">
            {LOCALES.map((value) => (
              <Link
                key={value}
                // Dinamik yollarda (/user/[id]) parametreler korunur.
                href={{ pathname, params } as unknown as ComponentProps<typeof Link>['href']}
                locale={value}
                lang={value}
                aria-current={value === locale ? 'true' : undefined}
                className={choice(value === locale)}
                data-testid={`menu-locale-${value}`}
              >
                {tLanguage(value)}
              </Link>
            ))}
          </div>
        </section>

        <section aria-label={t('theme.label')} className="flex flex-col gap-2">
          <p className={HEADING}>{t('theme.label')}</p>
          <div className="grid grid-cols-2 gap-2">
            {THEMES.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={value === theme}
                onClick={() => {
                  setTheme(value);
                  document.documentElement.dataset.theme = value;
                  document.cookie = themeCookie(value);
                }}
                className={choice(value === theme)}
                data-testid={`menu-theme-${value}`}
              >
                {t(`theme.${value}`)}
              </button>
            ))}
          </div>
        </section>

        {user ? (
          <form action={logoutAction}>
            <Button type="submit" variant="outline" className="w-full" data-testid="menu-logout">
              {t('logout')}
            </Button>
          </form>
        ) : null}
      </div>
    </div>
  );
}

function MenuLink({ testId, ...props }: ComponentProps<typeof Link> & { readonly testId: string }) {
  return (
    <Link
      {...props}
      className="flex items-center gap-3 rounded-lg px-2 py-2.5 font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
      data-testid={testId}
    />
  );
}
