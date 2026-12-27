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

/** Marketin oyunları (`GET /v1/games`), afiş ve ilan sayılarıyla. */
export function useGames(): GamesState {
  const { api } = useSession();
  const { market, locale } = usePreferences();
  const [state, setState] = useState<Omit<GamesState, 'reload'>>({
    status: 'loading',
    games: [],
    error: null,
  });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    void api.request<{ items: GameItem[] }>('/v1/games', { auth: false }).then((result) => {
      if (!live) return;
      setState(
        result.ok
          ? { status: 'ready', games: result.data.items, error: null }
          : { status: 'error', games: [], error: result.error.message },
      );
    });
    return () => {
      live = false;
    };
  }, [api, market, locale, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { ...state, reload };
}
