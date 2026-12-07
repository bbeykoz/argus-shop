import { getMarketConfig, listMarketConfigs } from '@argus/config';
import { isMarket } from '@argus/types';
import { Card, cn } from '@argus/ui';
import { notFound } from 'next/navigation';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { routing } from '../../i18n/routing';

/**
 * Faz 0 iskeleti: market seçici ve seçili marketin yapılandırması (salt okunur).
 * Faz 8'de rol tabanlı erişim, market bazlı ayar düzenleme ve denetim kaydı eklenecek.
 */
export default async function AdminHome({ params, searchParams }: PageProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const requested = (await searchParams).market;
  const market = isMarket(requested) ? requested : 'TR';
  const config = getMarketConfig(market);
  const t = await getTranslations('common');

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10">
      <h1 className="text-2xl font-bold">{t('admin.title')}</h1>
      <p role="alert" className="rounded-md bg-warning p-3 text-sm text-warning-foreground">
        {t('admin.authPending')}
      </p>

      <nav aria-label={t('admin.marketSelector')} className="flex gap-2">
        {listMarketConfigs().map(({ code }) => (
          <a
            key={code}
            href={`?market=${code}`}
            aria-current={code === market ? 'page' : undefined}
            className={cn(
              'rounded-md border border-border px-3 py-1 text-sm',
              code === market && 'bg-primary text-primary-foreground',
            )}
          >
            {t(`market.${code}`)}
          </a>
        ))}
      </nav>

      <Card>
        <h2 className="mb-4 text-lg font-semibold" data-testid="selected-market">
          {t('admin.selectedMarket', { market: t(`market.${market}`) })}
        </h2>
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <dt className="text-muted-foreground">{t('admin.currency')}</dt>
          <dd>{config.currency}</dd>
          <dt className="text-muted-foreground">{t('admin.defaultLanguage')}</dt>
          <dd>{t(`language.${config.defaultLocale}`)}</dd>
          <dt className="text-muted-foreground">{t('admin.supportedLanguages')}</dt>
          <dd>{config.supportedLocales.map((l) => t(`language.${l}`)).join(', ')}</dd>
          <dt className="text-muted-foreground">{t('admin.timeZone')}</dt>
          <dd>{config.timeZone}</dd>
        </dl>
      </Card>
    </main>
  );
}
