import { formatMoney } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { serverEnv } from '../../env';
import { Link } from '../../i18n/navigation';
import type { SearchResult } from '../../lib/listing-api';
import { mapScope, placeLinkState } from '../../lib/map-search';
import type { SearchState } from '../../lib/search-url';
import { loadMap, loadPlaceFilter } from '../../server/search';
import { SearchMap } from './search-map';

/** Adres kalıbındaki yer; istemcide baloncuğun kimliğiyle değişir. */
const PLACE_TOKEN = '00000000-0000-4000-8000-000000000000';

/**
 * Haritada arama (giydirme b4, ADR-0105): solda ilçe baloncukları, sağda ilçe listesi; ilçe
 * seçilince o ilçenin ilanları. Liste bağlantılardan oluşur: harita açılmasa da, betik olmasa da,
 * klavyeyle de aynı iş yapılır.
 */
export async function MapView({
  result,
  state,
  hrefFor,
  locale,
}: {
  readonly result: SearchResult;
  readonly state: SearchState;
  readonly hrefFor: (state: SearchState) => string;
  readonly locale: Locale;
}) {
  const t = await getTranslations('web.search.mapView');
  const { interpreted } = result;
  const [map, chosen] = await Promise.all([
    loadMap(mapScope(state)),
    loadPlaceFilter(state.placeId ?? interpreted?.placeId),
  ]);
  const { mapStyleUrl } = serverEnv();
  const places = map.ok ? map.data.places : [];
  const inProvince = chosen.provinceId ? new Set(chosen.districts.map((d) => d.id)) : null;
  const listed = inProvince ? places.filter((place) => inProvince.has(place.id)) : places;
  const hrefOf = (placeId?: string) => hrefFor(placeLinkState(state, placeId, interpreted));
  const { districtId } = chosen;
  const selected = [...chosen.districts].find((place) => place.id === districtId);

  return (
    <div className="flex flex-col gap-2" data-testid="search-map">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="lg:sticky lg:top-20 lg:self-start">
          {mapStyleUrl ? (
            <SearchMap
              places={places}
              selectedId={districtId}
              focusIds={inProvince ? listed.map((place) => place.id) : null}
              hrefPattern={hrefOf(PLACE_TOKEN)}
              placeToken={PLACE_TOKEN}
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
              {selected?.name ?? t('districts')}
            </h2>
            {chosen.provinceId ? (
              <a
                href={hrefOf(districtId ? chosen.provinceId : undefined)}
                className="rounded text-sm font-medium text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                data-testid="map-all"
              >
                {t('all')}
              </a>
            ) : null}
          </div>
          {districtId ? (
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
                          {formatMoney(card.price, locale)}
                        </span>
                      ) : null}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="flex flex-col" data-testid="map-districts">
              {listed.map((place) => (
                <li key={place.id}>
                  <a
                    href={hrefOf(place.id)}
                    className={cn(
                      'flex flex-col rounded-lg px-2 py-1.5 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                    )}
                  >
                    <span className="font-medium">
                      {place.name}
                      {place.province && !inProvince ? (
                        <span className="font-normal text-muted-foreground">{`, ${place.province}`}</span>
                      ) : null}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t('districtCount', { count: place.count })}
                      {place.minPrice
                        ? ` · ${t('cheapest', { price: formatMoney(place.minPrice, locale) })}`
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
        {map.ok && map.data.unplaced > 0 ? ` ${t('unplaced', { count: map.data.unplaced })}` : null}
      </p>
    </div>
  );
}
