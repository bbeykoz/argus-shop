import type { Currency, Locale } from '@argus/types';
import { buttonVariants } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { activeFilters, type ActiveFilter } from '../../lib/active-filters';
import type { SearchResult } from '../../lib/listing-api';
import { rangeLabel } from '../../lib/range-label';
import type { FilterAttribute, SearchState } from '../../lib/search-url';

/**
 * Seçili süzgeçler, tek tek kapatılan çiplerle (giydirme b3). `chain` alanlarının (marka, seri,
 * model) yoldaki seçimi sol ağaçta ve başlıkta durur; burada da kaldırılabilir.
 */
export async function ActiveFilters({
  state,
  attributes,
  facets,
  labels,
  hrefFor,
  clearHref,
  currency,
  locale,
}: {
  readonly state: SearchState;
  readonly attributes: readonly FilterAttribute[];
  readonly facets: SearchResult['facets'] | null;
  /** Yoldaki değerlerin etiketleri (sonuçta sayımı olmasa da). */
  readonly labels: ReadonlyMap<string, string>;
  readonly hrefFor: (state: SearchState) => string;
  readonly clearHref: string;
  readonly currency: Currency;
  readonly locale: Locale;
}) {
  const t = await getTranslations('web.search');
  const filters = activeFilters(state, attributes);
  if (filters.length === 0) return null;
  const facetOf = (key: string) => facets?.attributes.find((f) => f.key === key);

  function text(filter: ActiveFilter): string {
    switch (filter.kind) {
      case 'text':
        return `“${filter.text}”`;
      case 'price':
        return (
          rangeLabel(
            { min: state.priceMin, max: state.priceMax },
            { kind: 'money', currency },
            locale,
          ) ?? ''
        );
      case 'range': {
        const unit = facetOf(filter.attribute.key)?.unit ?? null;
        const range = rangeLabel(filter.range, { kind: 'number', unit }, locale) ?? '';
        return `${filter.attribute.name}: ${range}`;
      }
      case 'option': {
        const { attribute, value } = filter;
        if (attribute.type === 'BOOLEAN') {
          return `${attribute.name}: ${t(value === 'true' ? 'yes' : 'no')}`;
        }
        const facet = facetOf(attribute.key);
        const bucket =
          facet && 'buckets' in facet ? facet.buckets.find((b) => b.value === value) : null;
        return labels.get(value) ?? bucket?.label ?? value;
      }
      case 'flag':
        switch (filter.flag) {
          case 'business':
            return t(`sellers.${state.business ? 'business' : 'individual'}`);
          case 'since':
            return t(`sinces.${state.since ?? 'any'}`);
          case 'noReplaced':
          case 'noPaint':
            return t(`body.${filter.flag}`);
          default:
            return t(`active.${filter.flag}`);
        }
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="active-filters">
      <ul aria-label={t('active.label')} className="contents">
        {filters.map((filter) => {
          const name = text(filter);
          return (
            <li key={filter.id}>
              <a
                href={hrefFor(filter.next)}
                aria-label={t('active.remove', { name })}
                className="group inline-flex items-center gap-1.5 rounded-full bg-muted py-1 pl-3 pr-2 text-xs font-medium transition-colors hover:bg-danger-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                data-testid={`active-${filter.id}`}
              >
                {name}
                <span aria-hidden className="text-sm leading-none text-muted-foreground">
                  ×
                </span>
              </a>
            </li>
          );
        })}
      </ul>
      {filters.length > 1 ? (
        <a href={clearHref} className={buttonVariants({ variant: 'link', size: 'sm' })}>
          {t('clear')}
        </a>
      ) : null}
    </div>
  );
}
