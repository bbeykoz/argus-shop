import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { useSession } from './session';

/** `GET /v1/me/favorites/ids` en fazla 50 kimlik alır. */
export const FAVORITE_BATCH = 50;

export type ToggleOutcome = 'added' | 'removed' | 'login' | 'failed';

export interface Favorites {
  isFavorite(listingId: string): boolean;
  /** Kartlar görününce çağrılır: bilinmeyen kimliklerin favori durumu toplu sorulur. */
  check(listingIds: readonly string[]): void;
  /** İyimser: kalp hemen değişir, API reddederse geri alınır. Oturum yoksa `login`. */
  toggle(listingId: string): Promise<ToggleOutcome>;
  /** Favori olduğu bilinen ilanlar (ör. Favorilerim listesinden gelenler). */
  remember(listingIds: readonly string[]): void;
}

const FavoritesContext = createContext<Favorites | null>(null);

export function FavoritesProvider({ children }: { readonly children: ReactNode }) {
  const session = useSession();
  const signedIn = session.status === 'signedIn';
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const checked = useRef(new Set<string>());

  // Giriş ve çıkışta bilinenler sıfırlanır; başka hesaba geçiş her zaman çıkıştan geçer.
  // Açılıştaki oturum yüklemesi (`loading` → …) ve kullanıcı bilgisinin sonradan gelmesi
  // sıfırlamaz: o arada öğrenilenler kaybolmasın.
  const previous = useRef(session.status);
  useEffect(() => {
    const before = previous.current;
    previous.current = session.status;
    if (before === 'loading' || before === session.status) return;
    checked.current = new Set();
    setIds(new Set());
  }, [session.status]);

  const check = useCallback(
    (listingIds: readonly string[]) => {
      if (!signedIn) return;
      const unknown = [...new Set(listingIds)].filter((id) => !checked.current.has(id));
      if (unknown.length === 0) return;
      for (const id of unknown) checked.current.add(id);
      for (let i = 0; i < unknown.length; i += FAVORITE_BATCH) {
        const batch = unknown.slice(i, i + FAVORITE_BATCH);
        void session.api
          .request<{ ids: string[] }>(`/v1/me/favorites/ids?ids=${batch.join(',')}`)
          .then((result) => {
            if (!result.ok) {
              for (const id of batch) checked.current.delete(id);
              return;
            }
            if (result.data.ids.length === 0) return;
            setIds((prev) => new Set([...prev, ...result.data.ids]));
          });
      }
    },
    [session.api, signedIn],
  );

  const toggle = useCallback(
    async (listingId: string): Promise<ToggleOutcome> => {
      if (!signedIn) return 'login';
      const adding = !ids.has(listingId);
      const apply = (on: boolean) =>
        setIds((prev) => {
          const next = new Set(prev);
          if (on) next.add(listingId);
          else next.delete(listingId);
          return next;
        });
      apply(adding);
      checked.current.add(listingId);
      const result = await session.api.request(`/v1/me/favorites/${listingId}`, {
        method: adding ? 'PUT' : 'DELETE',
        ...(adding ? { body: {} } : {}),
      });
      if (!result.ok) {
        apply(!adding);
        return 'failed';
      }
      return adding ? 'added' : 'removed';
    },
    [ids, session.api, signedIn],
  );

  const remember = useCallback((listingIds: readonly string[]) => {
    if (listingIds.length === 0) return;
    for (const id of listingIds) checked.current.add(id);
    setIds((prev) => new Set([...prev, ...listingIds]));
  }, []);

  const value = useMemo<Favorites>(
    () => ({ isFavorite: (id) => ids.has(id), check, toggle, remember }),
    [ids, check, toggle, remember],
  );
  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}

export function useFavorites(): Favorites {
  const value = useContext(FavoritesContext);
  if (!value) throw new Error('useFavorites, FavoritesProvider içinde kullanılmalı');
  return value;
}
