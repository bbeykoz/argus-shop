import { addRecent, parseRecent, recentStorageKey, type Market } from '@argus/types';
import { File, Paths } from 'expo-file-system';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ListingCard, PublicListing } from './api/listing-types';
import { usePreferences } from './preferences';

/** Cihazdaki liste deposu; testlerde bellek içi sahtesi verilir. */
export interface RecentStore {
  read(market: Market): Promise<string | null>;
  write(market: Market, raw: string): Promise<void>;
}

const recentFile = (market: Market) =>
  new File(Paths.document, `${recentStorageKey(market).replaceAll(':', '-')}.json`);

/**
 * Uygulama belgeler klasöründe market başına bir JSON dosyası. Kişisel veri değil (yalnızca ilan
 * kartları) ama sunucuya da gitmez (Faz 3d kararı).
 */
export const fileRecentStore: RecentStore = {
  async read(market) {
    const file = recentFile(market);
    return file.exists ? file.text() : null;
  },
  async write(market, raw) {
    const file = recentFile(market);
    if (!file.exists) file.create();
    file.write(raw);
  },
};

/** Gezilen ilanın kartı (ilk fotoğraf kapak, en alttaki iki yer adı). */
export function recentCardOf(listing: PublicListing): ListingCard {
  return {
    id: listing.id,
    slug: listing.slug,
    title: listing.title,
    status: listing.status,
    price: listing.price,
    cover: listing.photos[0]?.thumb ?? null,
    place: (listing.location?.path ?? [])
      .slice(-2)
      .reverse()
      .map((place) => place.name),
    safePayment: listing.safePayment,
    publishedAt: listing.publishedAt,
  };
}

export interface RecentlyViewed {
  readonly items: readonly ListingCard[];
  /** Yalnızca yayında veya satılmış ilan kaydedilir. */
  record(listing: PublicListing): void;
  clear(): void;
}

const EMPTY: RecentlyViewed = { items: [], record: () => undefined, clear: () => undefined };

const RecentContext = createContext<RecentlyViewed | null>(null);

export function RecentlyViewedProvider({
  children,
  store = fileRecentStore,
}: {
  readonly children: ReactNode;
  readonly store?: RecentStore;
}) {
  const { market } = usePreferences();
  const [items, setItems] = useState<readonly ListingCard[]>([]);
  const itemsRef = useRef(items);
  itemsRef.current = items;

  useEffect(() => {
    let stopped = false;
    setItems([]);
    // Market seçilmeden (karşılama ekranı) liste yok.
    if (!market) return;
    void store
      .read(market)
      .then((raw) => {
        if (!stopped) setItems(parseRecent(raw) as ListingCard[]);
      })
      .catch(() => undefined);
    return () => {
      stopped = true;
    };
  }, [market, store]);

  const save = useCallback(
    (next: readonly ListingCard[]) => {
      if (!market) return;
      itemsRef.current = next;
      setItems(next);
      void store.write(market, JSON.stringify(next)).catch(() => undefined);
    },
    [market, store],
  );

  const record = useCallback(
    (listing: PublicListing) => {
      if (listing.status !== 'ACTIVE' && listing.status !== 'SOLD') return;
      save(addRecent(itemsRef.current, recentCardOf(listing)));
    },
    [save],
  );
  const clear = useCallback(() => save([]), [save]);

  const value = useMemo(() => ({ items, record, clear }), [items, record, clear]);
  return <RecentContext.Provider value={value}>{children}</RecentContext.Provider>;
}

/** Sağlayıcı yoksa (ör. tek ekran testleri) boş liste, kayıt yapılmaz. */
export function useRecentlyViewed(): RecentlyViewed {
  return useContext(RecentContext) ?? EMPTY;
}
