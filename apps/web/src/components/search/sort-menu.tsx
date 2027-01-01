import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import type { SearchState } from '../../lib/search-url';
import { sortOptions, withSort } from '../../lib/sort-options';
import { ToolbarPopover } from './toolbar-popover';

/** Sonuçların üstündeki sıralama; seçenekler bağlantıdır, betik olmadan da çalışır. */
export async function SortMenu({
  state,
  hrefFor,
}: {
  readonly state: SearchState;
  readonly hrefFor: (state: SearchState) => string;
}) {
  const t = await getTranslations('web.search');
  const options = sortOptions(state);
  const current = state.sort ?? options[0]!;
  const name = (sort: (typeof options)[number]) =>
    t(`sorts.${sort === 'recommended' && state.like ? 'similar' : sort}`);
  return (
    <ToolbarPopover id="sort" label={t('sort')} value={name(current)} quiet={!state.sort}>
      <ul className="flex flex-col p-2 md:w-56">
        {options.map((option) => (
          <li key={option}>
            <a
              href={hrefFor(withSort(state, option))}
              aria-current={option === current ? 'true' : undefined}
              className={cn(
                'block rounded-lg px-3 py-2 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                option === current && 'font-semibold text-accent',
              )}
            >
              {name(option)}
            </a>
          </li>
        ))}
      </ul>
    </ToolbarPopover>
  );
}
