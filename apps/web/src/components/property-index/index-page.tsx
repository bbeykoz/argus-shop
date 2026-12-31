import { formatCount, formatDate, formatMoney } from '@argus/i18n';
import type { Market } from '@argus/types';
import { Alert, Card, trendOf } from '@argus/ui';
import { TrendChart } from '@argus/ui/trend-chart';
import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { serverEnv } from '../../env';
import { getPathname, Link } from '../../i18n/navigation';
import type { MoneyView } from '../../lib/listing-api';
import { alternateLanguages } from '../../lib/listing-seo';
import {
  dotPath,
  hasHistory,
  INDEX_KINDS,
  indexHref,
  indexRows,
  projection,
  type IndexKind,
  type PropertyIndex,
} from '../../lib/property-index';
import { changeOf } from '../../lib/seller-summary';
import { pageContext } from '../../server/context';
import { shareImage } from '../../server/share-image';
import { loadPropertyIndex } from '../../server/property-index';
import { categoryTrailById } from '../../server/search';
import { Glyph } from '../world/glyph';
import { HomeValue } from './home-value';
import { IndexExplorer } from './index-explorer';

const CHART_IDS: Readonly<Record<IndexKind, string>> = { sale: 'index-sale', rent: 'index-rent' };

/** Yerin okunur adı: "Kadıköy, İstanbul"; ülkede marketin adı. */
async function placeName(view: PropertyIndex, market: Market): Promise<string> {
  if (view.path.length === 0) return (await getTranslations('common'))(`market.${market}`);
  return view.path
    .map((place) => place.name)
    .toReversed()
    .join(', ');
}

export async function indexMetadata(slugs: readonly string[]): Promise<Metadata> {
  const [t, { market, locale, config }, result] = await Promise.all([
    getTranslations('web.propertyIndex'),
    pageContext(),
    loadPropertyIndex(slugs.join('/')),
  ]);
  if (!result.ok) return { title: t('title'), robots: { index: false } };
  const place = await placeName(result.data, market);
  const base = serverEnv().siteUrls[market];
  const path = (l: typeof locale) => getPathname({ href: indexHref(slugs), locale: l });
  return {
    title: t('metaTitle', { place }),
    description: t('metaDescription', { place }),
    alternates: {
      canonical: `${base}${path(locale)}`,
      languages: alternateLanguages(base, config.defaultLocale, path),
    },
    openGraph: {
      type: 'website',
      images: [shareImage(market, locale, { kind: 'property-index' })],
    },
    // Fiyatı bilinmeyen yerin sayfası boştur; arama motoruna verilmez.
    ...(result.data.sale || result.data.rent ? {} : { robots: { index: false, follow: true } }),
  };
}

/**
 * Emlak endeksi (rakip farkı 4, ADR-0132): ülke, il ve ilçe aynı sayfadır. Üstte üç sayı, altında
 * fiyat haritası ve sıralaması, ev değeri hesabı ve haftalık geçmiş.
 */
export async function PropertyIndexPage({ slugs }: { readonly slugs: readonly string[] }) {
  const [t, { market, locale, config }, result] = await Promise.all([
    getTranslations('web.propertyIndex'),
    pageContext(),
    loadPropertyIndex(slugs.join('/')),
  ]);
  const limits = config.priceInsight.propertyIndex;
  // Adreste tanınmayan yer: API 404, biçimi bozuk adres 400 döner.
  if (!limits.enabled || (!result.ok && [400, 404].includes(result.error.status))) notFound();
  if (!result.ok) {
    return (
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10">
        <h1 className="text-3xl font-black tracking-tight">{t('title')}</h1>
        <Alert tone="danger">{t('unavailable')}</Alert>
      </div>
    );
  }
  const view = result.data;
  const place = await placeName(view, market);
  const placeId = view.path.at(-1)?.id;
  const [city, district] = view.path;
  const trails = await Promise.all(
    INDEX_KINDS.map((kind) =>
      view.categories[kind] ? categoryTrailById(view.categories[kind]) : [],
    ),
  );
  const money = (value: MoneyView) => formatMoney(value, locale, { trimZeros: true });
  const perArea = (value: MoneyView) => t('perArea', { price: money(value) });

  const positions = view.areas.flatMap(({ lng, lat }) =>
    lng !== null && lat !== null ? [[lng, lat] as const] : [],
  );
  const dots = view.dots.length > 0 ? view.dots : positions;
  const map = projection([...dots, ...positions]);
  const rows = {
    sale: indexRows(view.areas, 'sale', map),
    rent: indexRows(view.areas, 'rent', map),
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:py-10">
      <header className="flex flex-col gap-3">
        {city ? (
          <nav aria-label={t('breadcrumb')} className="text-sm text-muted-foreground">
            <ol className="flex flex-wrap gap-1.5">
              <li>
                <Link href={indexHref([])} className="hover:underline">
                  {t('title')}
                </Link>
              </li>
              {district ? (
                <li className="flex gap-1.5">
                  <span aria-hidden>›</span>
                  <Link href={indexHref([city.slug])} className="hover:underline">
                    {city.name}
                  </Link>
                </li>
              ) : null}
              <li className="flex gap-1.5" aria-current="page">
                <span aria-hidden>›</span>
                {(district ?? city).name}
              </li>
            </ol>
          </nav>
        ) : null}
        <h1
          className="text-balance text-3xl font-black tracking-tight sm:text-5xl"
          data-testid="index-title"
        >
          {city ? place : t('title')}
        </h1>
        <p className="max-w-2xl text-pretty text-muted-foreground sm:text-lg">
          {city ? t('placeLead') : t('lead', { place })}
        </p>
      </header>

      <ul className="grid gap-4 md:grid-cols-3">
        {INDEX_KINDS.map((kind, i) => {
          const stat = view[kind];
          const trail = trails[i] ?? [];
          return (
            <Tile key={kind} title={t(`tiles.${kind}`)} testId={`index-${kind}`}>
              {stat ? (
                <>
                  <Headline>{perArea(stat.median)}</Headline>
                  <Change basisPoints={view.change[kind]} text={t} />
                  <p className="text-sm text-muted-foreground">
                    {t('tiles.range', { low: money(stat.low), high: money(stat.high) })}
                  </p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">{t('tiles.unknown')}</p>
              )}
              {trail.length > 0 ? (
                <Link
                  href={{
                    pathname: '/[...path]',
                    params: { path: trail.map((node) => node.slug) },
                    ...(placeId ? { query: { place: placeId } } : {}),
                  }}
                  prefetch={false}
                  className="mt-auto pt-1 text-sm font-semibold text-primary hover:underline"
                >
                  {stat
                    ? t(`tiles.browse.${kind}`, {
                        count: stat.count,
                        shown: formatCount(stat.count, locale),
                      })
                    : t('tiles.browse.any')}
                </Link>
              ) : null}
            </Tile>
          );
        })}
        <Tile title={t('tiles.years')} testId="index-years">
          {view.years === null ? (
            <p className="text-sm text-muted-foreground">{t('tiles.unknown')}</p>
          ) : (
            <>
              <Headline>{t('tiles.yearsValue', { years: view.years })}</Headline>
              <p className="text-sm text-muted-foreground">{t('tiles.yearsNote')}</p>
            </>
          )}
        </Tile>
      </ul>

      <IndexExplorer
        title={city ? t('districtsTitle', { place: city.name }) : t('citiesTitle')}
        rows={rows}
        base={city ? [city.slug] : []}
        current={district?.slug ?? null}
        ground={map ? dotPath(dots, map) : ''}
        aspect={map?.aspect ?? null}
        locale={locale}
      />

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          {view.sale || view.rent ? (
            <HomeValue place={place} stats={{ sale: view.sale, rent: view.rent }} locale={locale} />
          ) : null}
          <aside className="flex items-start gap-3 rounded-2xl bg-muted p-5 text-sm">
            <Glyph name="search" className="size-6 shrink-0 text-trust" />
            <div className="flex flex-col gap-1">
              <h2 className="font-bold">{t('howTitle')}</h2>
              <p>{t('how', { sample: limits.minSample, sellers: limits.minSellers })}</p>
            </div>
          </aside>
        </div>
        <Card className="flex min-w-0 flex-col gap-6">
          <h2 className="text-xl font-bold sm:text-2xl">{t('history.title')}</h2>
          {INDEX_KINDS.some((kind) => hasHistory(view, kind)) ? (
            <>
              {INDEX_KINDS.filter((kind) => hasHistory(view, kind)).map((kind) => (
                <History key={kind} view={view} kind={kind} title={t(`history.${kind}`)} />
              ))}
              <HistoryTable view={view} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground" data-testid="index-no-history">
              {t('history.none')}
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}

function Tile({
  title,
  testId,
  children,
}: {
  readonly title: string;
  readonly testId: string;
  readonly children: ReactNode;
}) {
  return (
    <li
      className="flex flex-col gap-1.5 rounded-2xl border border-border bg-card p-5"
      data-testid={testId}
    >
      <h2 className="text-sm font-semibold text-muted-foreground">{title}</h2>
      {children}
    </li>
  );
}

function Headline({ children }: { readonly children: ReactNode }) {
  return (
    <strong className="text-3xl font-black tabular-nums leading-tight tracking-tight sm:text-4xl">
      {children}
    </strong>
  );
}

/** Üç aylık değişim. Artış ya da düşüş iyi veya kötü sayılmaz: renksizdir. */
function Change({
  basisPoints,
  text: t,
}: {
  readonly basisPoints: number | null;
  readonly text: Awaited<ReturnType<typeof getTranslations<'web.propertyIndex'>>>;
}) {
  const change = changeOf(basisPoints);
  if (!change) return null;
  return (
    <p className="text-sm font-semibold">
      {t(`change.${change.direction}`, { rate: change.rate })}
    </p>
  );
}

async function History({
  view,
  kind,
  title,
}: {
  readonly view: PropertyIndex;
  readonly kind: IndexKind;
  readonly title: string;
}) {
  const [t, { locale }] = await Promise.all([getTranslations('web.propertyIndex'), pageContext()]);
  const trend = trendOf(
    view.history.map((point) => ({ day: point.week, value: point[kind] })),
    (row) => (row.value === null ? null : row.value / 100),
    {
      day: (value) => weekLabel(value, locale),
      number: (value) =>
        formatMoney({ amountMinor: Math.round(value * 100), currency: view.currency }, locale, {
          trimZeros: true,
        }),
      tick: (value) => formatCount(value, locale),
      noData: '—',
    },
  );
  return (
    <TrendChart
      title={title}
      kind="line"
      points={trend.points}
      ticks={trend.ticks}
      max={trend.max}
      emptyLabel={t('history.none')}
      testId={CHART_IDS[kind]}
    />
  );
}

const weekLabel = (value: string, locale: Parameters<typeof formatDate>[1]) =>
  formatDate(new Date(`${value}T00:00:00Z`), locale, 'UTC');

async function HistoryTable({ view }: { readonly view: PropertyIndex }) {
  const [t, { locale }] = await Promise.all([getTranslations('web.propertyIndex'), pageContext()]);
  const text = (value: number | null) =>
    value === null
      ? t('history.gap')
      : formatMoney({ amountMinor: value, currency: view.currency }, locale, { trimZeros: true });
  return (
    <details>
      <summary className="cursor-pointer text-sm font-semibold text-primary">
        {t('history.table')}
      </summary>
      <div
        className="mt-3 max-h-80 overflow-auto"
        role="region"
        aria-label={t('history.table')}
        tabIndex={0}
      >
        <table className="w-full text-sm" data-testid="index-table">
          <thead className="sticky top-0 bg-card-solid text-left text-xs text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pr-3 font-medium">
                {t('history.week')}
              </th>
              {INDEX_KINDS.map((kind) => (
                <th key={kind} scope="col" className="px-2 py-2 text-right font-medium">
                  {t(`history.${kind}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.history.toReversed().map((point) => (
              <tr key={point.week} className="border-t border-border tabular-nums">
                <th scope="row" className="whitespace-nowrap py-1.5 pr-3 text-left font-normal">
                  {weekLabel(point.week, locale)}
                </th>
                {INDEX_KINDS.map((kind) => (
                  <td key={kind} className="whitespace-nowrap px-2 py-1.5 text-right">
                    {text(point[kind])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
