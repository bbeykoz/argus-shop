import type { SearchToolbarConfig } from '@argus/config';
import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { SearchState } from '../../lib/search-url';

/** Satıcı sekmeleri (giydirme b3, sahibinden düzeni): Tümü, Sahibinden, Galeriden. */
export async function SellerTabs({
  state,
  hrefFor,
  businessSeller,
}: {
  readonly state: SearchState;
  readonly hrefFor: (state: SearchState) => string;
  readonly businessSeller: SearchToolbarConfig['businessSeller'];
}) {
  const t = await getTranslations('web.search.tabs');
  const { page: _page, business, ...rest } = state;
  const tabs = [
    { key: 'all', value: undefined },
    { key: 'individual', value: false },
    { key: businessSeller, value: true },
  ] as const;
  return (
    <nav aria-label={t('label')} data-testid="seller-tabs">
      <ul className="flex gap-1 overflow-x-auto border-b border-border [scrollbar-width:none]">
        {tabs.map(({ key, value }) => (
          <li key={key}>
            <a
              href={hrefFor(value === undefined ? rest : { ...rest, business: value })}
              aria-current={business === value ? 'page' : undefined}
              className={cn(
                '-mb-px block whitespace-nowrap rounded-t-lg border-b-2 px-4 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none',
                business === value
                  ? 'border-primary bg-card text-foreground'
                  : 'border-transparent text-muted-foreground hover:bg-card hover:text-foreground',
              )}
              data-testid={`seller-tab-${key}`}
            >
              {t(key)}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
