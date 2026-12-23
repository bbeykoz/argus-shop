import { useCallback, useEffect, useRef, useState } from 'react';
import type { ListingCard, Page } from './api/listing-types';
import { useSession } from './session';

export interface SellerListings {
  readonly items: readonly ListingCard[];
  readonly status: 'idle' | 'loading' | 'refreshing' | 'loadingMore' | 'ready' | 'error';
  readonly error: string | null;
  refresh(): void;
  more(): void;
}

/**
 * Satıcının yayındaki ilanları (`GET /v1/users/:id/listings`, imleçli). Profil ve mağaza ekranı
 * kullanır; satıcı kimliği bilinene kadar (`null`) istek yok.
 */
export function useSellerListings(sellerId: string | null): SellerListings {
  const { api } = useSession();
  const [items, setItems] = useState<readonly ListingCard[]>([]);
  const [status, setStatus] = useState<SellerListings['status']>('idle');
  const [error, setError] = useState<string | null>(null);
  const cursor = useRef<string | null>(null);
  const busy = useRef(false);

  const load = useCallback(
    async (mode: 'loading' | 'refreshing' | 'loadingMore') => {
      if (!sellerId || busy.current) return;
      if (mode === 'loadingMore' && !cursor.current) return;
      busy.current = true;
      setStatus(mode);
      setError(null);
      const after = mode === 'loadingMore' ? cursor.current : null;
      const result = await api.request<Page<ListingCard>>(
        `/v1/users/${encodeURIComponent(sellerId)}/listings${after ? `?cursor=${encodeURIComponent(after)}` : ''}`,
        { auth: false },
      );
      busy.current = false;
      if (!result.ok) {
        setStatus('error');
        setError(result.error.message);
        return;
      }
      cursor.current = result.data.nextCursor;
      setItems((current) =>
        mode === 'loadingMore' ? [...current, ...result.data.items] : result.data.items,
      );
      setStatus('ready');
    },
    [api, sellerId],
  );

  useEffect(() => {
    cursor.current = null;
    setItems([]);
    void load('loading');
  }, [load]);

  return {
    items,
    status,
    error,
    refresh: () => void load('refreshing'),
    more: () => void load('loadingMore'),
  };
}
