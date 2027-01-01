import { formatCount, formatPrice } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { Alert } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { serverEnv } from '../../env';
import { Link } from '../../i18n/navigation';
import type { SearchResult } from '../../lib/listing-api';
import { areaLinkState, placeLinkState, type MapSide } from '../../lib/map-search';
import type { SearchState } from '../../lib/search-url';
import type { MapData } from '../../server/search';
import { SearchMap } from './search-map';
import { FILTERS_ANCHOR } from './search-toolbar';

/** Adres kalıbındaki yer; istemcide baloncuğun kimliğiyle değişir. */
const PLACE_TOKEN = '00000000-0000-4000-8000-000000000000';
/** Adres kalıbındaki alan; istemcide çizilen alanla değişir. */
const AREA_TOKEN = '0_0_0_0_0_0';
/** Çizilen alanın altında adı yazılan ilçe sayısı. */
const AREA_NAMES = 6;

/**
 * Haritada arama (giydirme b4, ADR-0105): solda ilçe baloncukları, sağda ilçe listesi; ilçe
 * seçilince o ilçenin ilanları. Liste bağlantılardan oluşur: harita açılmasa da, betik olmasa da,
 * klavyeyle de aynı iş yapılır.
 */
export async function MapView({
  result,
  data,
  state,
  hrefFor,
  locale,
}: {
  readonly result: SearchResult;
  readonly data: MapData;
  readonly state: SearchState;
  readonly hrefFor: (state: SearchState) => string;
  readonly locale: Locale;
}) {
  const t = await getTranslations('web.search.mapView');
  const { interpreted } = result;
  if (!data.ok) return <Alert tone="danger">{data.message}</Alert>;
  const { places, unplaced, chosen, side } = data;
  const { mapStyleUrl } = serverEnv();
  const hrefOf = (placeId?: string) => hrefFor(placeLinkState(state, placeId, interpreted));
  const { provinceId, districtId } = chosen;

  return (
    <div className="flex flex-col gap-2" data-testid="search-map">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="lg:sticky lg:top-20 lg:self-start">
          {mapStyleUrl ? (
            <SearchMap
              places={places}
              selectedId={districtId}
              focusIds={provinceId ? side.districts.map((place) => place.id) : null}
              hrefPattern={hrefOf(PLACE_TOKEN)}
              placeToken={PLACE_TOKEN}
              drawn={state.drawn ?? null}
              areaIds={state.drawn ? side.districts.map((place) => place.id) : null}
              areaPattern={hrefFor(areaLinkState(state, AREA_TOKEN, interpreted))}
              areaToken={AREA_TOKEN}
              clearAreaHref={hrefOf()}
              styleUrl={mapStyleUrl}
              locale={locale}
            />
          ) : null}
        </div>
        <section
          aria-labelledby="map-side-title"
          className="flex flex-col gap-2 lg:max-h-[36rem] lg:overflow-y-auto"
        >
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="map-side-title" className="font-semibold">
              {state.drawn
                ? t('drawn')
                : side.kind === 'districts'
                  ? t('districts')
                  : (side.name ?? t('listings'))}
            </h2>
            {provinceId ? (
              <a
                href={hrefOf(districtId ? provinceId : undefined)}
                className="rounded text-sm font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                data-testid="map-all"
              >
                {t('all')}
              </a>
            ) : null}
          </div>
          {state.drawn ? (
            <DrawnNote districts={side.districts} hrefOf={hrefOf} locale={locale} />
          ) : null}
          {side.kind === 'listings' ? (
            <ul className="flex flex-col gap-2" data-testid="search-results">
              {result.items.map((card) => (
                <li key={card.id}>
                  <Link
                    href={{
                      pathname: '/listing/[slug]',
                      params: { slug: listingSlugParam(card.slug, card.id) },
                    }}
                    className="flex gap-3 rounded-lg border border-border bg-card p-2 transition duration-200 hover:-translate-y-0.5 hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transform-none motion-reduce:transition-none"
                    data-testid="listing-card"
                  >
                    {card.cover ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={card.cover}
                        alt=""
                        width={320}
                        height={240}
                        loading="lazy"
                        className="aspect-[4/3] w-24 shrink-0 self-start rounded bg-muted object-cover"
                      />
                    ) : (
                      <span aria-hidden className="aspect-[4/3] w-24 shrink-0 rounded bg-muted" />
                    )}
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="line-clamp-2 text-sm leading-snug">{card.title}</span>
                      {card.price ? (
                        <span className="text-sm font-bold tabular-nums text-price">
                          {formatPrice(card.price, locale)}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="flex flex-col" data-testid="map-districts">
              {side.districts.map((place) => (
                <li key={place.id}>
                  <a
                    href={hrefOf(place.id)}
                    className="flex flex-col rounded-lg px-2 py-1.5 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <span className="font-medium">
                      {place.name}
                      {place.province && !provinceId ? (
                        <span className="font-normal text-muted-foreground">{`, ${place.province}`}</span>
                      ) : null}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t('districtCount', { count: place.count })}
                      {place.minPrice
                        ? ` · ${t('cheapest', { price: formatPrice(place.minPrice, locale) })}`
                        : null}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <p className="text-xs text-muted-foreground">
        {t('approximate')}
        {unplaced > 0 ? ` ${t('unplaced', { count: unplaced })}` : null}
      </p>
    </div>
  );
}

/** Çizilen alanın ilçeleri ve ilan sayıları; ilan yoksa aramayı kaydetme önerisi. */
async function DrawnNote({
  districts,
  hrefOf,
  locale,
}: {
  readonly districts: MapSide['districts'];
  readonly hrefOf: (placeId: string) => string;
  readonly locale: Locale;
}) {
  const t = await getTranslations('web.search.mapView');
  const rest = districts.length - AREA_NAMES;
  return (
    <div className="flex flex-col gap-2" data-testid="map-drawn">
      {districts.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {districts.slice(0, AREA_NAMES).map((place) => (
            <li key={place.id}>
              <a
                href={hrefOf(place.id)}
                className="inline-flex gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
              >
                {place.name}
                <span className="font-normal tabular-nums">{formatCount(place.count, locale)}</span>
              </a>
            </li>
          ))}
          {rest > 0 ? (
            <li className="px-1 py-1 text-xs text-muted-foreground">
              {t('drawnMore', { count: rest })}
            </li>
          ) : null}
        </ul>
      ) : (
        <p className="text-sm">{t('drawnEmpty')}</p>
      )}
      <p className="text-xs text-muted-foreground">
        {t('drawnSave')}{' '}
        <a href={`#${FILTERS_ANCHOR}`} className="font-medium text-accent hover:underline">
          {t('drawnSaveLink')}
        </a>
      </p>
    </div>
  );
}
