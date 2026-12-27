import { presetRange, type SearchToolbarConfig, type ToolbarField } from '@argus/config';
import type { Currency, Locale } from '@argus/types';
import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { withAttribute } from '../../lib/active-filters';
import type { SearchResult } from '../../lib/listing-api';
import { rangeLabel, type Measure } from '../../lib/range-label';
import type { Range } from '../../lib/range-slider';
import {
  apiQuery,
  defaultSort,
  paramNames,
  type FilterAttribute,
  type SearchState,
  type Sort,
} from '../../lib/search-url';
import { OptionPopover } from './option-popover';
import { RangePopover } from './range-popover';
import { ToolbarPopover, type PanelForm } from './toolbar-popover';

/** Süzgeç panelinin (sol sütun) sayfa içi adresi; dar ekranda bu adresle açılır. */
export const FILTERS_ANCHOR = 'all-filters';

/** Panelin formu: süzgeç dışındaki adres; yolu eylem, sorgusu gizli alan olur. */
function panelForm(href: string): PanelForm {
  const url = new URL(href, 'http://argus.invalid');
  return { action: url.pathname, hidden: [...url.searchParams], resetHref: href };
}

/**
 * Sonuçların üstündeki araç çubuğu (giydirme b3): kök kategorinin yapılandırmasındaki alanlar,
 * sayfayla birlikte üstte kalır. Alanlar sol paneldekiyle aynı adres adlarını kullanır.
 */
export async function SearchToolbar({
  config,
  state,
  attributes,
  facets,
  total,
  labels,
  hrefFor,
  currency,
  locale,
  year,
}: {
  readonly config: SearchToolbarConfig;
  readonly state: SearchState;
  readonly attributes: readonly FilterAttribute[];
  readonly facets: SearchResult['facets'];
  /** Sayfadaki aramanın ilan sayısı. */
  readonly total: SearchResult['total'];
  /** Seçili seçeneklerin adları (`optionLabels`). */
  readonly labels: ReadonlyMap<string, string>;
  readonly hrefFor: (state: SearchState) => string;
  readonly currency: Currency;
  readonly locale: Locale;
  /** Marketin saat dilimindeki yıl ("son 5 yıl" için). */
  readonly year: number;
}) {
  const t = await getTranslations('web.search');
  const names = paramNames(attributes);
  const { page: _page, ...first } = state;
  const queryOf = (next: SearchState) => {
    const query = apiQuery(next, 1);
    query.delete('size');
    query.delete('sort');
    return query.toString();
  };
  const presetsOf = (field: ToolbarField, measure: Measure) =>
    (field.presets ?? []).map((preset) => {
      const range = presetRange(preset, year);
      return {
        range,
        label:
          'lastYears' in preset
            ? t('toolbar.lastYears', { years: preset.lastYears })
            : (rangeLabel(range, measure, locale) ?? ''),
      };
    });

  const range = (
    field: ToolbarField,
    label: string,
    params: readonly [string, string],
    value: Range,
    measure: Measure,
    without: SearchState,
  ) => (
    <RangePopover
      // Adres değişince panel yeni değerlerle başlar.
      key={`${field.key}:${value.min ?? ''}:${value.max ?? ''}`}
      id={field.key}
      label={label}
      attribute={field.key}
      names={params}
      value={value}
      measure={measure}
      presets={presetsOf(field, measure)}
      search={queryOf(without)}
      form={panelForm(hrefFor(without))}
      locale={locale}
    />
  );

  const items = config.fields.flatMap((field) => {
    if (field.key === 'price') {
      const { priceMin, priceMax, ...without } = first;
      const value = {
        ...(priceMin === undefined ? {} : { min: priceMin }),
        ...(priceMax === undefined ? {} : { max: priceMax }),
      };
      const measure = { kind: 'money', currency } as const;
      return [range(field, t('toolbar.price'), ['min', 'max'], value, measure, without)];
    }
    const attribute = attributes.find((a) => a.key === field.key);
    const facet = facets.attributes.find((f) => f.key === field.key);
    if (!attribute || !facet) return [];
    const name = names.get(field.key)!;
    const filter = state.attributes[field.key];
    const without = withAttribute(state, attributes, field.key, {});
    if ('min' in facet) {
      const { min, max } = filter ?? {};
      const value = {
        ...(min === undefined ? {} : { min }),
        ...(max === undefined ? {} : { max }),
      };
      const measure = { kind: 'number', unit: facet.unit } as const;
      return [
        range(field, attribute.name, [`${name}_min`, `${name}_max`], value, measure, without),
      ];
    }
    const selected = filter?.values ?? [];
    const options = [
      // Seçili ama bu sonuçlarda olmayan değer de kaldırılabilsin.
      ...selected
        .filter((v) => !facet.buckets.some((b) => b.value === v))
        .map((value) => ({
          value,
          label: labels.get(`${field.key}:${value}`) ?? value,
          count: 0,
        })),
      ...facet.buckets.map((b) => ({ ...b, label: b.label ?? b.value })),
    ];
    if (options.length === 0) return [];
    return [
      <OptionPopover
        key={`${field.key}:${selected.join()}`}
        id={field.key}
        label={attribute.name}
        name={name}
        options={options}
        selected={selected}
        exclusive={attribute.type === 'SELECT'}
        total={selected.length === 0 ? total : null}
        form={panelForm(hrefFor(without))}
        locale={locale}
      />,
    ];
  });
  if (items.length < 2) return null;

  const sorts: Sort[] = [
    ...(defaultSort(state) === 'recommended' ? (['recommended'] as const) : []),
    'newest',
    'popular',
    'priceAsc',
    'priceDesc',
    ...(state.placeId ? (['nearest'] as const) : []),
  ];
  const sort = state.sort && sorts.includes(state.sort) ? state.sort : sorts[0]!;
  return (
    <nav
      aria-label={t('toolbar.label')}
      className="sticky top-0 z-20 -mx-4 border-y border-border bg-background/95 px-4 backdrop-blur lg:mx-0 lg:rounded-2xl lg:border lg:px-3"
      data-testid="search-toolbar"
    >
      <ul className="flex items-center gap-2 overflow-x-auto py-2.5 pr-6 [mask-image:linear-gradient(to_right,#000_calc(100%-1.5rem),transparent)] [scrollbar-width:none]">
        <li className="lg:hidden">
          <a
            href={`#${FILTERS_ANCHOR}`}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-muted px-3.5 py-2 text-[0.8125rem] font-semibold"
          >
            {t('toolbar.allFilters')}
          </a>
        </li>
        {items.map((item) => (
          <li key={item.key}>{item}</li>
        ))}
        <li>
          <ToolbarPopover
            id="sort"
            label={t('toolbar.sort')}
            value={state.sort ? t(`sorts.${sort}`) : null}
          >
            <ul className="flex flex-col p-2 md:w-56">
              {sorts.map((option) => (
                <li key={option}>
                  <a
                    href={hrefFor(
                      option === sorts[0] ? withoutSort(first) : { ...first, sort: option },
                    )}
                    aria-current={option === sort ? 'true' : undefined}
                    className={cn(
                      'block rounded-lg px-3 py-2 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      option === sort && 'font-semibold text-accent',
                    )}
                  >
                    {t(`sorts.${option === 'recommended' && state.like ? 'similar' : option}`)}
                  </a>
                </li>
              ))}
            </ul>
          </ToolbarPopover>
        </li>
      </ul>
    </nav>
  );
}

function withoutSort({ sort: _sort, ...state }: SearchState): SearchState {
  return state;
}
