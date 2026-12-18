import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListingGrid } from '../components/listing-grid';
import type { FavoriteItem, ListingCard, Page } from '../lib/api/listing-types';
import { useFavorites } from '../lib/favorites';
import { useSession } from '../lib/session';

interface State {
  readonly items: readonly ListingCard[];
  readonly nextCursor: string | null;
  readonly status: 'loading' | 'refreshing' | 'loadingMore' | 'ready' | 'error';
  readonly error: string | null;
}

/** Favorilerim: yayından kalkan ilanlar listelenmez; kalbe dokunulunca listeden düşer. */
export default function FavoritesScreen() {
  const { t } = useTranslation();
  const { api } = useSession();
  const favorites = useFavorites();
  const { remember } = favorites;
  const [state, setState] = useState<State>({
    items: [],
    nextCursor: null,
    status: 'loading',
    error: null,
  });
  const stateRef = useRef(state);
  stateRef.current = state;

  const load = useCallback(
    async (mode: 'loading' | 'refreshing' | 'loadingMore') => {
      const cursor = mode === 'loadingMore' ? stateRef.current.nextCursor : null;
      if (mode === 'loadingMore' && !cursor) return;
      setState((prev) => ({ ...prev, status: mode, error: null }));
      const result = await api.request<Page<FavoriteItem>>(
        `/v1/me/favorites${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`,
      );
      if (!result.ok) {
        setState((prev) => ({ ...prev, status: 'error', error: result.error.message }));
        return;
      }
      const cards = result.data.items.flatMap((item) => (item.listing ? [item.listing] : []));
      remember(cards.map((card) => card.id));
      setState((prev) => ({
        items: mode === 'loadingMore' ? [...prev.items, ...cards] : cards,
        nextCursor: result.data.nextCursor,
        status: 'ready',
        error: null,
      }));
    },
    [api, remember],
  );

  useEffect(() => {
    void load('loading');
  }, [load]);

  const visible = state.items.filter((item) => favorites.isFavorite(item.id));

  return (
    <ListingGrid
      testID="favorites-screen"
      items={visible}
      loading={state.status === 'loading'}
      loadingMore={state.status === 'loadingMore'}
      refreshing={state.status === 'refreshing'}
      error={state.error}
      emptyText={t('favorites.empty')}
      onRefresh={() => void load('refreshing')}
      onEndReached={() => {
        if (stateRef.current.status === 'ready') void load('loadingMore');
      }}
      onRetry={() => void load(state.items.length > 0 ? 'loadingMore' : 'loading')}
    />
  );
}
