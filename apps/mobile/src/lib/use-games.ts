import { useCallback, useEffect, useState } from 'react';
import type { GameItem } from './api/listing-types';
import { usePreferences } from './preferences';
import { useSession } from './session';

export interface GamesState {
  readonly status: 'loading' | 'ready' | 'error';
  readonly games: readonly GameItem[];
  readonly error: string | null;
  reload(): void;
}

const EMPTY = { status: 'loading', games: [], error: null } as const;

/**
 * Marketin oyunları (`GET /v1/games`), afiş ve ilan sayılarıyla. Yenileme başarısız olursa ekrandaki
 * liste kalır; market veya dil değişince baştan yüklenir.
 */
export function useGames(): GamesState {
  const { api } = useSession();
  const { market, locale } = usePreferences();
  const scope = `${market}:${locale}`;
  const [state, setState] = useState<Omit<GamesState, 'reload'> & { readonly scope: string }>({
    ...EMPTY,
    scope,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    void api.request<{ items: GameItem[] }>('/v1/games', { auth: false }).then((result) => {
      if (!live) return;
      setState((last) =>
        result.ok
          ? { scope, status: 'ready', games: result.data.items, error: null }
          : {
              scope,
              status: 'error',
              games: last.scope === scope ? last.games : [],
              error: result.error.message,
            },
      );
    });
    return () => {
      live = false;
    };
  }, [api, scope, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  const { status, games, error } = state.scope === scope ? state : EMPTY;
  return { status, games, error, reload };
}
