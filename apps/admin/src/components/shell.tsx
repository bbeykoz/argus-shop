import type { Market } from '@argus/types';
import { Button, cn, LogoMark } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { Link } from '../i18n/navigation';
import { marketSegment, navGroups, type Staff } from '../lib/staff';
import { logoutAction } from '../server/actions/auth';
import { AdminNav } from './admin-nav';
import { LocaleSelect } from './locale-select';

function tabClass(active: boolean) {
  return cn(
    'rounded-md px-3 py-1.5 text-sm font-medium',
    active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted',
  );
}

/** Panel iskeleti: üstte market seçici, dil ve çıkış; solda role göre başlıklı menü (vitrin 3). */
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
      <header className="border-b border-border bg-[image:var(--argus-band-gradient)] text-band-foreground shadow-lg shadow-black/20">
        <div className="mx-auto flex max-w-[96rem] flex-wrap items-center gap-4 px-4 py-3">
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
      <div className="mx-auto flex w-full max-w-[96rem] flex-1 flex-col gap-6 px-4 py-6 lg:flex-row lg:items-start">
        <AdminNav
          home={{ href: `/${segment}`, label: t('nav.home'), icon: 'home' }}
          groups={navGroups(staff).map(({ group, items }) => ({
            key: group,
            label: t(`nav.groups.${group}`),
            items: items.map((item) => ({
              href: `/${segment}${item.path}`,
              label: t(`nav.${item.key}`),
              icon: item.key,
            })),
          }))}
        />
        <main id="main" className="w-full min-w-0 flex-1">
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
