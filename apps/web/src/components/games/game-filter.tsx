'use client';

import { matchesGame } from '@argus/i18n';
import { useTranslations } from 'next-intl';
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { bestGame, wallState, type GameTile } from '../../lib/games';

type GameName = Pick<GameTile, 'value' | 'name'>;

interface FilterState {
  readonly query: string;
  readonly setQuery: (query: string) => void;
  /** Süzülen oyun sayısı; yazı yokken bütün oyunlar. */
  readonly found: number;
  /** En yakın oyunun bağlantısını açar; oyun yoksa `false`. */
  readonly open: () => boolean;
}

const FilterContext = createContext<FilterState | null>(null);

function useFilter(): FilterState {
  const state = useContext(FilterContext);
  if (!state) throw new Error('GameFilter dışında kullanıldı');
  return state;
}

/**
 * Duvarı yazdıkça süzer (giydirme e1). Oyunlar sunucuda çizilir ve JavaScript'siz de bağlantıdır;
 * burada yalnızca uymayan karolar (`data-game`) gizlenir. Süzerken gereksiz bölümler
 * (`data-hide-filtering`) kapanır.
 */
export function GameFilter({
  games,
  children,
}: {
  readonly games: readonly GameName[];
  readonly children: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState('');
  const matches = useMemo(
    () => new Set(games.filter((game) => matchesGame(game, query)).map((game) => game.value)),
    [games, query],
  );
  const filtering = matches.size < games.length;

  useEffect(() => {
    for (const tile of root.current?.querySelectorAll<HTMLElement>('[data-game]') ?? []) {
      tile.hidden = !matches.has(tile.dataset.game!);
    }
    for (const part of root.current?.querySelectorAll<HTMLElement>('[data-hide-filtering]') ?? []) {
      part.hidden = filtering;
    }
  }, [matches, filtering]);

  const state = useMemo<FilterState>(
    () => ({
      query,
      setQuery,
      found: matches.size,
      open: () => {
        const value = bestGame(games, query);
        const tile = value
          ? root.current?.querySelector<HTMLElement>(`[data-game="${CSS.escape(value)}"] a`)
          : null;
        tile?.click();
        return Boolean(tile);
      },
    }),
    [games, matches, query],
  );
  return (
    <FilterContext value={state}>
      <div ref={root} data-filtering={filtering ? '' : undefined}>
        {children}
      </div>
    </FilterContext>
  );
}

/** Oyun arama kutusu. JavaScript yoksa ya da oyun bulunmazsa bölümün ilanlarında arar. */
export function GameSearch({
  action,
  categoryId,
  total,
}: {
  readonly action: string;
  readonly categoryId: string;
  readonly total: number;
}) {
  const t = useTranslations('web.games');
  const { query, setQuery, found, open } = useFilter();
  const id = useId();
  return (
    <form
      action={action}
      role="search"
      onSubmit={(event) => {
        if (open()) event.preventDefault();
      }}
      className="flex w-full max-w-xl flex-col gap-2"
      data-testid="game-search"
    >
      <label htmlFor={id} className="sr-only">
        {t('search')}
      </label>
      <input type="hidden" name="category" value={categoryId} />
      <div className="game-search flex h-14 items-center gap-2 rounded-2xl border border-input bg-card/90 pl-4 pr-2 shadow-lg backdrop-blur focus-within:ring-2 focus-within:ring-ring">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          className="size-5 shrink-0 text-muted-foreground"
        >
          <path d="M4 11a7 7 0 1 0 14 0 7 7 0 0 0-14 0M20 20l-4-4" />
        </svg>
        <input
          id={id}
          name="q"
          type="search"
          autoComplete="off"
          maxLength={100}
          placeholder={total > 0 ? t('placeholder', { count: total }) : t('search')}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
        <button
          type="submit"
          className="h-10 shrink-0 rounded-xl bg-accent px-5 text-sm font-bold text-accent-foreground transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {t('submit')}
        </button>
      </div>
      <p aria-live="polite" className="min-h-5 text-sm text-muted-foreground">
        {total === 0 ? null : query.trim() ? t('found', { count: found }) : t('hint')}
      </p>
    </form>
  );
}

/** Süzgeçte oyun kalmayınca ya da liste alınamayınca: bölümün ilanlarında arama bağlantısı. */
export function GameWallEmpty({
  action,
  categoryId,
  total,
}: {
  readonly action: string;
  readonly categoryId: string;
  readonly total: number;
}) {
  const t = useTranslations('web.games');
  const { query, found } = useFilter();
  const state = wallState(total, found);
  if (state === 'tiles') return null;
  const text = query.trim();
  const params = new URLSearchParams({ category: categoryId, ...(text ? { q: text } : {}) });
  return (
    <p
      className="rounded-2xl border border-dashed border-border p-8 text-center text-muted-foreground"
      data-testid="games-none"
    >
      {state === 'none' ? t('none', { query: query.trim() }) : t('unavailable')}{' '}
      <a
        href={`${action}?${params.toString()}`}
        className="font-semibold text-primary hover:underline"
      >
        {t('searchListings')}
      </a>
    </p>
  );
}
