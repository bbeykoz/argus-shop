import type { Market } from '@argus/types';
import { Badge, Button, cn, LogoMark } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '../i18n/navigation';
import { marketSegment, navFor, type Staff } from '../lib/staff';
import { logoutAction } from '../server/actions/auth';
import { LocaleSelect } from './locale-select';
import { NavLink } from './nav-link';

function tabClass(active: boolean) {
  return cn(
    'rounded-md px-3 py-1.5 text-sm font-medium',
    active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
  );
}

/** Panel iskeleti: üstte market seçici, dil ve çıkış; solda role göre menü. */
export async function AdminShell({
  staff,
  market,
  children,
}: {
  readonly staff: Staff;
  readonly market: Market;
  readonly children: ReactNode;
}) {
  const t = await getTranslations('admin');
  const tCommon = await getTranslations('common');
  const segment = marketSegment(market);
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:p-2">
        {t('nav.skip')}
      </a>
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-3">
          <Link href={`/${segment}`} className="flex items-center gap-2 font-semibold">
            <LogoMark size={28} title={tCommon('appName')} />
            {t('title')}
          </Link>
          <nav
            aria-label={t('market.selector')}
            className="flex gap-1"
            data-testid="market-selector"
          >
            {staff.staffMarkets.map((code) => (
              <Link
                key={code}
                href={`/${marketSegment(code)}`}
                aria-current={code === market ? 'page' : undefined}
                className={tabClass(code === market)}
              >
                {tCommon(`market.${code}`)}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <LocaleSelect />
            <span
              className="hidden text-sm text-muted-foreground sm:inline"
              data-testid="staff-name"
            >
              {staff.displayName ?? staff.email}
            </span>
            <form action={logoutAction}>
              <Button type="submit" variant="outline" size="sm">
                {t('nav.logout')}
              </Button>
            </form>
          </div>
        </div>
      </header>
      <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 md:flex-row">
        <nav aria-label={t('nav.label')} className="flex shrink-0 gap-1 md:w-48 md:flex-col">
          <NavLink href={`/${segment}`} exact>
            {t('nav.home')}
          </NavLink>
          {navFor(staff).map((item) => (
            <NavLink key={item.key} href={`/${segment}${item.path}`}>
              {t(`nav.${item.key}`)}
            </NavLink>
          ))}
          <div className="mt-2 hidden flex-wrap gap-1 md:flex">
            {staff.staffRoles.map((role) => (
              <Badge key={role}>{t(`roles.${role}`)}</Badge>
            ))}
          </div>
        </nav>
        <main id="main" className="min-w-0 flex-1">
          {children}
        </main>
      </div>
    </div>
  );
}

/** Rol veya market yetkisi olmayan sayfa. */
export async function NoAccess() {
  const t = await getTranslations('admin.noAccess');
  return (
    <section className="flex flex-col gap-3" data-testid="no-access">
      <h1 className="text-2xl font-bold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('body')}</p>
      <Link href="/" className="text-sm font-medium text-primary hover:underline">
        {t('home')}
      </Link>
    </section>
  );
}
