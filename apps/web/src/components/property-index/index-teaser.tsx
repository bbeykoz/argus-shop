import { formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { buttonVariants } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { Link } from '../../i18n/navigation';
import { indexHref, indexRows } from '../../lib/property-index';
import { loadPropertyIndex } from '../../server/property-index';

const PLACES = 5;

/** Emlak girişindeki endeks bandı: ülkenin fiyatı ve en pahalı iller (ADR-0132). */
export async function IndexTeaser({ locale }: { readonly locale: Locale }) {
  const [t, result] = await Promise.all([
    getTranslations('web.propertyIndex'),
    loadPropertyIndex(''),
  ]);
  if (!result.ok || !result.data.sale) return null;
  const { sale, areas } = result.data;
  const price = (value: typeof sale.median) =>
    t('perArea', { price: formatMoney(value, locale, { trimZeros: true }) });
  return (
    <section
      aria-labelledby="index-teaser"
      className="index-band flex flex-wrap items-center justify-between gap-x-8 gap-y-5 rounded-2xl border border-border p-5 sm:p-6"
      data-testid="index-teaser"
    >
      <div className="flex flex-col gap-1">
        <h2 id="index-teaser" className="text-lg font-bold">
          {t('title')}
        </h2>
        <p className="text-3xl font-black tabular-nums tracking-tight">{price(sale.median)}</p>
        <p className="text-sm text-muted-foreground">{t('teaser')}</p>
      </div>
      <ul className="flex flex-wrap gap-2">
        {indexRows(areas, 'sale', null)
          .slice(0, PLACES)
          .map((row) => (
            <li key={row.slug}>
              <Link
                href={indexHref([row.slug])}
                prefetch={false}
                className="flex min-h-11 flex-col rounded-xl border border-border bg-card px-3 py-2 text-sm transition-colors hover:border-chart"
              >
                <span className="font-semibold">{row.name}</span>
                <span className="tabular-nums text-muted-foreground">{price(row.median)}</span>
              </Link>
            </li>
          ))}
      </ul>
      <Link
        href={indexHref([])}
        prefetch={false}
        className={buttonVariants({ variant: 'outline', size: 'sm' })}
        data-testid="index-teaser-link"
      >
        {t('open')}
      </Link>
    </section>
  );
}
