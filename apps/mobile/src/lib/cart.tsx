import { getMarketConfig } from '@argus/config';
import { guestPut, putGuestLine, type GuestLine } from '@argus/types';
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
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import type { CartCount, CartView } from './api/cart-types';
import { usePreferences } from './preferences';
import { useSession } from './session';
import { guestCartStore } from './storage';

/** İşlem sonucu: başarıda `null`, hatada kullanıcının dilinde mesaj. */
export type CartError = string | null;

export type CartLoad =
  { readonly ok: true; readonly view: CartView } | { readonly ok: false; readonly message: string };

export interface CartWelcome {
  readonly merged: number;
  readonly skipped: number;
}

export interface Cart {
  readonly count: number;
  /** `other`: hesap başka pazarda, burada sepet yok. */
  readonly mode: 'loading' | 'guest' | 'member' | 'other';
  has(listingId: string): boolean;
  add(listingId: string, quantity: number): Promise<CartError>;
  setQuantity(listingId: string, quantity: number): Promise<CartError>;
  remove(listingId: string): Promise<CartError>;
  /** Fiyatlı ve denetlenmiş sepet; ziyaretçide API önizlemesinden. */
  load(): Promise<CartLoad>;
  /** Girişte hesaba geçen ürünler; kapatılınca `null`. */
  readonly welcome: CartWelcome | null;
  dismissWelcome(): void;
}

/** API nedenleri nokta ayraçlı anahtardır (`payment.errors.*`): i18next ad alanına çevrilir. */
export function reasonText(t: TFunction, reason: string, values: Record<string, number> = {}) {
  return t([reason.replace('.', ':'), 'payment:errors.listingUnavailable'], values);
}

const EMPTY: Cart = {
  count: 0,
  mode: 'loading',
  has: () => false,
  add: async () => null,
  setQuantity: async () => null,
  remove: async () => null,
  load: async () => ({ ok: false, message: '' }),
  welcome: null,
  dismissWelcome: () => undefined,
};

const CartContext = createContext<Cart | null>(null);

/**
 * Sepet (giydirme d5, ADR-0103): üyede API'de, ziyaretçide cihazda (yalnızca ilan kimliği ve
 * adet, market başına). Girişte cihazdaki ürünler hesaba katılır; başarısız olursa cihazda kalır.
 */
export function CartProvider({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation();
  const { api, status, me } = useSession();
  const { market, suggestedMarket } = usePreferences();
  const current = market ?? suggestedMarket;
  const max = getMarketConfig(current).payments.cart.maxItems;
  // Üyenin pazarı `/v1/me` ile gelir; gelmeden birleştirme de yapılmaz.
  const wanted =
    status === 'signedOut' ? 'guest' : !me ? 'loading' : me.market === current ? 'member' : 'other';
  const key = `${wanted}:${current}:${me?.id ?? ''}`;

  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const [syncedKey, setSyncedKey] = useState('');
  const [welcome, setWelcome] = useState<CartWelcome | null>(null);
  const lines = useRef<readonly GuestLine[]>([]);
  const mode = syncedKey === key ? wanted : 'loading';

  const keepLines = useCallback(
    async (next: readonly GuestLine[]) => {
      lines.current = next;
      setIds(new Set(next.map((line) => line.listingId)));
      await guestCartStore.write(current, next);
    },
    [current],
  );

  useEffect(() => {
    if (wanted === 'loading') return;
    let stopped = false;
    void (async () => {
      const stored = wanted === 'other' ? [] : await guestCartStore.read(current, max);
      if (stopped) return;
      let known = stored.map((line) => line.listingId);
      if (wanted === 'member') {
        if (stored.length > 0) {
          const merged = await api.request<{ merged: readonly string[]; skipped: number }>(
            '/v1/cart/merge',
            { method: 'POST', body: { items: stored } },
          );
          if (merged.ok) {
            await guestCartStore.write(current, []);
            if (!stopped) {
              setWelcome({ merged: merged.data.merged.length, skipped: merged.data.skipped });
            }
          }
        }
        const count = await api.request<CartCount>('/v1/cart/count');
        known = count.ok ? [...count.data.listingIds] : [];
      }
      if (stopped) return;
      lines.current = wanted === 'guest' ? stored : [];
      setIds(new Set(known));
      setSyncedKey(key);
    })().catch(() => {
      // Cihaz deposu okunamadı: sepet boş açılır.
      if (!stopped) setSyncedKey(key);
    });
    return () => {
      stopped = true;
    };
  }, [api, current, key, max, wanted]);

  const preview = useCallback(
    (items: readonly GuestLine[]) =>
      api.request<CartView>('/v1/cart/preview', { method: 'POST', auth: false, body: { items } }),
    [api],
  );

  const putAsGuest = useCallback(
    async (listingId: string, quantity: number, how: 'add' | 'set'): Promise<CartError> => {
      const result = await preview([{ listingId, quantity: 1 }]);
      if (!result.ok) return result.error.message;
      const { stores, unavailable } = result.data;
      const put = guestPut(lines.current, stores[0]?.items[0] ?? unavailable[0], {
        listingId,
        quantity,
        mode: how,
        max,
      });
      if (!put.ok) return reasonText(t, put.reason, { max: put.max ?? 0 });
      await keepLines(put.lines);
      return null;
    },
    [keepLines, max, preview, t],
  );

  const add = useCallback(
    async (listingId: string, quantity: number): Promise<CartError> => {
      if (mode === 'guest') return putAsGuest(listingId, quantity, 'add');
      const result = await api.request(`/v1/cart/items/${listingId}`, {
        method: 'POST',
        body: { quantity },
      });
      if (!result.ok) return result.error.message;
      setIds((now) => new Set([...now, listingId]));
      return null;
    },
    [api, mode, putAsGuest],
  );

  const setQuantity = useCallback(
    async (listingId: string, quantity: number): Promise<CartError> => {
      if (mode === 'guest') return putAsGuest(listingId, quantity, 'set');
      const result = await api.request(`/v1/cart/items/${listingId}`, {
        method: 'PUT',
        body: { quantity },
      });
      return result.ok ? null : result.error.message;
    },
    [api, mode, putAsGuest],
  );

  const remove = useCallback(
    async (listingId: string): Promise<CartError> => {
      if (mode === 'guest') {
        await keepLines(putGuestLine(lines.current, listingId, 0));
        return null;
      }
      const result = await api.request(`/v1/cart/items/${listingId}`, { method: 'DELETE' });
      if (!result.ok) return result.error.message;
      setIds((now) => new Set([...now].filter((id) => id !== listingId)));
      return null;
    },
    [api, keepLines, mode],
  );

  const load = useCallback(async (): Promise<CartLoad> => {
    const result =
      mode === 'guest' ? await preview(lines.current) : await api.request<CartView>('/v1/cart');
    if (!result.ok) return { ok: false, message: result.error.message };
    const view = result.data;
    // Ödeme, süre dolması veya başka cihaz sepeti değiştirmiş olabilir: sayaç ekranla eşitlenir.
    const shown = [...view.stores.flatMap((store) => store.items), ...view.unavailable];
    if (mode === 'member') setIds(new Set(shown.map((line) => line.listingId)));
    return { ok: true, view };
  }, [api, mode, preview]);

  const dismissWelcome = useCallback(() => setWelcome(null), []);
  const value = useMemo<Cart>(
    () => ({
      count: ids.size,
      mode,
      has: (listingId) => ids.has(listingId),
      add,
      setQuantity,
      remove,
      load,
      welcome,
      dismissWelcome,
    }),
    [add, dismissWelcome, ids, load, mode, remove, setQuantity, welcome],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

/** Sağlayıcı yoksa (ör. tek ekran testleri) boş sepet. */
export function useCart(): Cart {
  return useContext(CartContext) ?? EMPTY;
}
