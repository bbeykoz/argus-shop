import { formatCount } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { cn } from '@argus/ui';
import { getTranslations } from 'next-intl/server';
import { gameChips, gameSorts } from '../../lib/game-page';
import type { SearchResult } from '../../lib/listing-api';
import type { FilterAttribute, SearchState } from '../../lib/search-url';

type FlagLabel =
  'instant' | 'safePay' | 'store' | 'freeShipping' | 'topRated' | 'fast' | 'priceDrop';

const PILL =
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[0.8125rem] font-semibold transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none';

/** Oyun ilanlarının hızlı süzgeçleri ve sıralaması (giydirme e2): hepsi bağlantı, betiksiz. */
export async function GameTools({
  state,
  attributes,
  facets,
  hrefFor,
  locale,
}: {
  readonly state: SearchState;
  readonly attributes: readonly FilterAttribute[];
  readonly facets: SearchResult['facets'] | null;
  readonly hrefFor: (state: SearchState) => string;
  readonly locale: Locale;
}) {
  const [t, tSearch] = await Promise.all([
    getTranslations('web.games.page'),
    getTranslations('web.search'),
  ]);
  return (
    <div className="flex flex-col gap-3">
      <nav aria-label={t('chips')} data-testid="game-chips">
        <ul className="flex gap-2 overflow-x-auto py-1 lg:flex-wrap">
          {gameChips(state, attributes, facets).map((chip) => (
            <li key={chip.id}>
              <a
                href={hrefFor(chip.next)}
                aria-current={chip.active ? 'true' : undefined}
                className={cn(
                  PILL,
                  chip.active ? 'border-primary bg-primary/15' : 'border-border bg-card',
                )}
                data-chip={chip.id}
              >
                {chip.kind === 'flag' ? t(`flags.${chip.label as FlagLabel}`) : chip.label}
                {chip.count === null ? null : (
                  <span className="font-normal text-muted-foreground">
                    {formatCount(chip.count, locale)}
                  </span>
                )}
                {chip.active ? <span aria-hidden>×</span> : null}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <nav aria-label={tSearch('toolbar.sort')} data-testid="game-sorts">
        <ul className="flex gap-1 overflow-x-auto border-b border-border">
          {gameSorts(state).map(({ sort, active, next }) => (
            <li key={sort}>
              <a
                href={hrefFor(next)}
                aria-current={active ? 'true' : undefined}
                className={cn(
                  '-mb-px block whitespace-nowrap border-b-2 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  active
                    ? 'border-primary font-bold'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )}
              >
                {tSearch(`sorts.${sort}`)}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
