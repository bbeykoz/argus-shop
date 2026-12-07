import { getMarketConfig } from '@argus/config';
import { formatDate, formatMoney } from '@argus/i18n';
import { LOCALES, money } from '@argus/types';
import { Card } from '@argus/ui';
import { headers } from 'next/headers';
import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { serverEnv } from '../../env';
import { Link } from '../../i18n/navigation';
import { routing } from '../../i18n/routing';
import { resolveRequestMarket } from '../../lib/market';

/** Faz 0 "merhaba dünya": market (alan adından) ve dil (URL'den) çözümlemesini gösterir. */
export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  const market = resolveRequestMarket(await headers(), serverEnv());
  const config = getMarketConfig(market);
  const t = await getTranslations('common');
  const tPayment = await getTranslations('payment');

  return (
    <main className="mx-auto flex max-w-2xl flex-col gap-6 px-4 py-12">
      <header>
        <h1 className="text-3xl font-bold">{t('appName')}</h1>
        <p className="text-muted-foreground">{t('tagline')}</p>
      </header>

      <Card>
        <p className="text-xl" data-testid="hello">
          {t('hello', { market: t(`market.${market}`) })}
        </p>
        <dl className="mt-4 grid grid-cols-2 gap-2 text-sm">
          <dt className="text-muted-foreground">{t('market.label')}</dt>
          <dd data-testid="market">{t(`market.${market}`)}</dd>
          <dt className="text-muted-foreground">{t('samplePrice')}</dt>
          <dd data-testid="price">{formatMoney(money(123_456, config.currency), locale)}</dd>
          <dt className="text-muted-foreground">{t('today')}</dt>
          <dd>{formatDate(new Date(), locale, config.timeZone)}</dd>
          <dt className="text-muted-foreground">
            {t('currencyLabel', { currency: config.currency })}
          </dt>
          <dd>{t('listingCount', { count: 0 })}</dd>
        </dl>
      </Card>

      <p role="note" className="rounded-md bg-warning p-3 text-sm text-warning-foreground">
        {tPayment('offPlatformWarning')}
      </p>

      <nav aria-label={t('language.label')} className="flex gap-3 text-sm">
        {LOCALES.map((l) => (
          <Link
            key={l}
            href="/"
            locale={l}
            aria-current={l === locale ? 'page' : undefined}
            className="underline-offset-4 hover:underline aria-[current=page]:font-semibold"
          >
            {t(`language.${l}`)}
          </Link>
        ))}
      </nav>
    </main>
  );
}
