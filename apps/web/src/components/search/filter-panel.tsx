import { currencySymbol, formatAmountInput, formatCount, formatNumberInput } from '@argus/i18n';
import type { Currency, Locale } from '@argus/types';
import { Button, buttonVariants, Card, Field, Input, Select } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { FacetView, PlaceView, SearchResult } from '../../lib/listing-api';
import type { SearchFocus } from '../../server/search-pages';
import {
  defaultSort,
  paramNames,
  SINCE,
  type FilterAttribute,
  type SearchState,
  type Sort,
} from '../../lib/search-url';

/** Seçimli alanda listede ilk bu kadar değer görünür; kalanı "Diğerleri" altında. */
const VISIBLE_OPTIONS = 8;

export interface PlaceFilter {
  readonly provinces: readonly PlaceView[];
  readonly provinceId: string | null;
  readonly districtId: string | null;
  readonly districts: readonly PlaceView[];
}

/** Boya/değişen çipleri: adres adı, durum alanı, çeviri anahtarı. */
const BODY_CHIPS = [
  { name: 'norep', state: 'noReplaced', label: 'noReplaced' },
  { name: 'nopaint', state: 'noPaint', label: 'noPaint' },
] as const;

/**
 * Süzgeç paneli: JavaScript'siz çalışan GET formu. Alan adları adresteki adlardır
 * (`lib/search-url`); sayfa gelen sorguyu düzgün adrese yönlendirir (boş alanlar atılır, tek
 * marka yola taşınır).
 */
export async function FilterPanel({
  action,
  clearHref,
  state,
  attributes: own,
  facets,
  places,
  currency,
  locale,
  bodyChips = false,
  chainKeys,
  focus = null,
}: {
  readonly action: string;
  readonly clearHref: string;
  readonly state: SearchState;
  readonly attributes: readonly FilterAttribute[];
  readonly facets: SearchResult['facets'] | null;
  readonly places: PlaceFilter;
  readonly currency: Currency;
  readonly locale: Locale;
  /** Boya/değişen çipleri: parça şeması olan kategoride (giydirme b2). */
  readonly bodyChips?: boolean;
  /** Sol ağaçta adım adım seçilen alanlar (marka, seri, model): burada kapalı durur. */
  readonly chainKeys?: ReadonlySet<string>;
  /** Metin aramasının hedef kategorisi: süzgeci seçilince arama o kategoride sürer. */
  readonly focus?: SearchFocus | null;
}) {
  const t = await getTranslations('web.search');
  const attributes = focus?.attributes ?? own;
  const counted = focus?.facets ?? facets?.attributes;
  const names = paramNames(attributes);
  const facetOf = (key: string) => counted?.find((f) => f.key === key);
  const symbol = currencySymbol(currency, locale);
  const first = defaultSort(state);
  const ranked = first === 'recommended';
  const sorts: Sort[] = [
    ...(ranked ? (['recommended'] as const) : []),
    'newest',
    'popular',
    ...(state.store ? (['bestselling'] as const) : []),
    'priceAsc',
    'priceDesc',
    ...(state.placeId ? (['nearest'] as const) : []),
  ];
  const placeholder = (value: number | null | undefined, money = false) =>
    value === null || value === undefined
      ? undefined
      : money
        ? formatAmountInput(value, currency, locale)
        : formatNumberInput(value, locale);

  return (
    <Card className="flex flex-col gap-3">
      <h2 className="font-semibold">{t('filters')}</h2>
      <form
        method="get"
        action={action}
        className="flex flex-col gap-4"
        data-testid="search-filters"
      >
        <Field id="filter-q" label={t('query')}>
          <Input
            id="filter-q"
            name="q"
            type="search"
            maxLength={200}
            defaultValue={state.q ?? ''}
            placeholder={t('queryPlaceholder')}
          />
        </Field>

        <Field id="filter-place" label={t('place')}>
          <Select id="filter-place" name="place" defaultValue={places.provinceId ?? ''}>
            <option value="">{t('anyPlace')}</option>
            {places.provinces.map((place) => (
              <option key={place.id} value={place.id}>
                {place.name}
              </option>
            ))}
          </Select>
        </Field>
        {places.districts.length > 0 ? (
          <Field id="filter-district" label={t('district')}>
            <Select id="filter-district" name="district" defaultValue={places.districtId ?? ''}>
              <option value="">{t('anyDistrict')}</option>
              {places.districts.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        <RangeFields
          id="filter-price"
          legend={t('price', { symbol })}
          names={['min', 'max']}
          values={[placeholder(state.priceMin, true), placeholder(state.priceMax, true)]}
          placeholders={[
            placeholder(facets?.price.min, true),
            placeholder(facets?.price.max, true),
          ]}
          labels={[t('min'), t('max')]}
        />

        {focus ? (
          <>
            <input type="hidden" name="in" value={focus.id} />
            <h3
              className="border-t border-border pt-4 text-sm font-semibold"
              data-testid="focus-title"
            >
              {t('focusTitle', { category: focus.name })}
            </h3>
          </>
        ) : null}
        {attributes.map((attribute) => {
          const name = names.get(attribute.key)!;
          const facet = facetOf(attribute.key);
          const filter = state.attributes[attribute.key];
          const legend = facet?.unit ? `${attribute.name} (${facet.unit})` : attribute.name;
          if (attribute.type === 'NUMBER') {
            const stats = facet && 'min' in facet ? facet : null;
            return (
              <RangeFields
                key={attribute.key}
                id={`filter-${attribute.key}`}
                legend={legend}
                names={[`${name}_min`, `${name}_max`]}
                values={[placeholder(filter?.min), placeholder(filter?.max)]}
                placeholders={[placeholder(stats?.min), placeholder(stats?.max)]}
                labels={[t('min'), t('max')]}
              />
            );
          }
          if (attribute.type === 'BOOLEAN') {
            const value = filter?.values?.[0];
            return (
              <Field key={attribute.key} id={`filter-${attribute.key}`} label={legend}>
                <Select
                  id={`filter-${attribute.key}`}
                  name={name}
                  defaultValue={value === 'true' ? '1' : value === 'false' ? '0' : ''}
                >
                  <option value="">{t('any')}</option>
                  <option value="1">{t('yes')}</option>
                  <option value="0">{t('no')}</option>
                </Select>
              </Field>
            );
          }
          // Bağımlı alan (model) üst alan seçilince görünür.
          if (attribute.dependsOn && !state.attributes[attribute.dependsOn]?.values?.length) {
            return null;
          }
          const selected = filter?.values ?? [];
          const list = (
            <OptionList
              key={attribute.key}
              legend={legend}
              name={name}
              facet={facet}
              selected={selected}
              locale={locale}
              more={(count) => t('more', { count })}
            />
          );
          return chainKeys?.has(attribute.key) ? (
            <details key={attribute.key} open={selected.length > 1}>
              <summary className="cursor-pointer text-sm font-medium">
                {t('tree.several', { name: attribute.name })}
              </summary>
              <div className="mt-2">{list}</div>
            </details>
          ) : (
            list
          );
        })}

        {bodyChips ? (
          <fieldset className="flex flex-wrap gap-2" data-testid="body-chips">
            <legend className="mb-1 text-sm font-medium">{t('body.legend')}</legend>
            {BODY_CHIPS.map(({ name, state: key, label }) => (
              <label
                key={name}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs font-medium transition-colors hover:border-trust has-[:checked]:border-trust has-[:checked]:bg-trust-muted has-[:checked]:text-trust has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
              >
                <input
                  type="checkbox"
                  name={name}
                  value="1"
                  defaultChecked={state[key] === true}
                  className="sr-only"
                  data-testid={`chip-${name}`}
                />
                <svg
                  aria-hidden
                  viewBox="0 0 16 16"
                  width={12}
                  height={12}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.5}
                >
                  <path d="M3 8.5l3.2 3L13 4.5" />
                </svg>
                {t(`body.${label}`)}
              </label>
            ))}
          </fieldset>
        ) : null}

        <fieldset className="flex flex-col gap-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="safe" value="1" defaultChecked={state.safePay === true} />
            {t('safePay')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="store"
              value="1"
              defaultChecked={state.store === true}
              data-testid="filter-store"
            />
            {t('storeOnly')}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="photos" value="1" defaultChecked={state.photos === true} />
            {t('photos')}
          </label>
        </fieldset>
        <Field id="filter-seller" label={t('seller')}>
          <Select
            id="filter-seller"
            name="seller"
            defaultValue={
              state.business === undefined ? '' : state.business ? 'business' : 'individual'
            }
          >
            <option value="">{t('sellers.any')}</option>
            <option value="individual">{t('sellers.individual')}</option>
            <option value="business">{t('sellers.business')}</option>
          </Select>
        </Field>
        <Field id="filter-since" label={t('since')}>
          <Select id="filter-since" name="since" defaultValue={state.since ?? ''}>
            <option value="">{t('sinces.any')}</option>
            {SINCE.map((since) => (
              <option key={since} value={since}>
                {t(`sinces.${since}`)}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="filter-sort" label={t('sort')}>
          <Select
            id="filter-sort"
            name="sort"
            defaultValue={state.sort && sorts.includes(state.sort) ? state.sort : ''}
          >
            <option value="">{t(`sorts.${state.like ? 'similar' : first}`)}</option>
            {sorts
              .filter((sort) => sort !== first)
              .map((sort) => (
                <option key={sort} value={sort}>
                  {t(`sorts.${sort}`)}
                </option>
              ))}
          </Select>
        </Field>
        {state.like ? <input type="hidden" name="like" value={state.like} /> : null}
        {state.drawn ? <input type="hidden" name="draw" value={state.drawn} /> : null}
        {state.view ? <input type="hidden" name="view" value={state.view} /> : null}
        {/* Hızlı filtre çipleri (giydirme d1) form gönderilince kaybolmaz. */}
        {state.department ? <input type="hidden" name="dept" value={state.department} /> : null}
        {state.freeShipping ? <input type="hidden" name="free" value="1" /> : null}
        {state.topRated ? <input type="hidden" name="top" value="1" /> : null}
        {state.fast ? <input type="hidden" name="fast" value="1" /> : null}
        {state.priceDrop ? <input type="hidden" name="drop" value="1" /> : null}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" size="sm" data-testid="search-apply">
            {t('apply')}
          </Button>
          <a href={clearHref} className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            {t('clear')}
          </a>
        </div>
      </form>
    </Card>
  );
}

function RangeFields({
  id,
  legend,
  names,
  values,
  placeholders,
  labels,
}: {
  readonly id: string;
  readonly legend: string;
  readonly names: readonly [string, string];
  readonly values: readonly [string | undefined, string | undefined];
  readonly placeholders: readonly [string | undefined, string | undefined];
  readonly labels: readonly [string, string];
}) {
  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {([0, 1] as const).map((index) => (
          <Input
            key={names[index]}
            id={`${id}-${index === 0 ? 'min' : 'max'}`}
            name={names[index]}
            inputMode="decimal"
            aria-label={`${legend}: ${labels[index]}`}
            placeholder={placeholders[index] ?? labels[index]}
            defaultValue={values[index] ?? ''}
          />
        ))}
      </div>
    </fieldset>
  );
}

function OptionList({
  legend,
  name,
  facet,
  selected,
  locale,
  more,
}: {
  readonly legend: string;
  readonly name: string;
  readonly facet: FacetView | undefined;
  readonly selected: readonly string[];
  readonly locale: Locale;
  readonly more: (count: number) => string;
}) {
  const buckets = facet && 'buckets' in facet ? facet.buckets : [];
  // Seçili ama bu sonuçlarda olmayan değer de işaretli görünür (kaldırılabilsin).
  const missing = selected
    .filter((value) => !buckets.some((b) => b.value === value))
    .map((value) => ({ value, label: null, count: 0 }));
  const options = [...missing, ...buckets];
  if (options.length === 0) return null;
  const option = (o: (typeof options)[number]) => (
    <label key={o.value} className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        name={name}
        value={o.value}
        defaultChecked={selected.includes(o.value)}
      />
      <span className="min-w-0 flex-1 truncate">{o.label ?? o.value}</span>
      <span className="text-xs text-muted-foreground">{formatCount(o.count, locale)}</span>
    </label>
  );
  const head = options.slice(0, VISIBLE_OPTIONS);
  const tail = options.slice(VISIBLE_OPTIONS);
  return (
    <fieldset className="flex flex-col gap-1.5" data-testid={`facet-${name}`}>
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      {head.map(option)}
      {tail.length > 0 ? (
        <details>
          <summary className="cursor-pointer text-sm text-primary">{more(tail.length)}</summary>
          <div className="mt-1.5 flex flex-col gap-1.5">{tail.map(option)}</div>
        </details>
      ) : null}
    </fieldset>
  );
}
