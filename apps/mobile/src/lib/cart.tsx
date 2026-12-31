import { getMarketConfig } from '@argus/config';
import { cartRef, guestPut, parseCartRef, putGuestLine, type GuestLine } from '@argus/types';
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
import { AppState } from 'react-native';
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
  /** Artık alınamayan ürünler. */
  readonly skipped: number;
  /** Hesabın sepeti dolduğu için cihazda kalan, hâlâ satıştaki ürünler. */
  readonly full: number;
}

export interface Cart {
  readonly count: number;
  /**
   * `other`: hesap başka pazarda, burada sepet yok. `unavailable`: hesap veya sepet bilgisi
   * alınamadı; `retry` ya da uygulamaya dönmek yeniden dener.
   */
  readonly mode: 'loading' | 'guest' | 'member' | 'other' | 'unavailable';
  has(listingId: string): boolean;
  /** `ref` satırın kimliğidir: ilan ya da ilan ve seçeneği (`cartRef`). */
  add(ref: string, quantity: number): Promise<CartError>;
  setQuantity(ref: string, quantity: number): Promise<CartError>;
  remove(ref: string): Promise<CartError>;
  /** Fiyatlı ve denetlenmiş sepet; ziyaretçide API önizlemesinden. */
  load(): Promise<CartLoad>;
  /** Üyenin sayacını sunucudan yeniler (ödeme veya vazgeçme sepeti değiştirmiş olabilir). */
  recount(): Promise<void>;
  retry(): Promise<void>;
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
  recount: async () => undefined,
  retry: async () => undefined,
  welcome: null,
  dismissWelcome: () => undefined,
};

const CartContext = createContext<Cart | null>(null);

/**
 * Sepet (giydirme d5, ADR-0103): üyede API'de, ziyaretçide cihazda (yalnızca ilan kimliği ve
 * adet, market başına). Girişte cihazdaki ürünler hesaba katılır; başarısız olursa cihazda kalır ve
 * sepet açılınca yeniden denenir.
 */
export function CartProvider({ children }: { readonly children: ReactNode }) {
  const { t } = useTranslation();
  const { api, status, me, meFailed, restored, reloadMe } = useSession();
  const { market, suggestedMarket } = usePreferences();
  const current = market ?? suggestedMarket;
  const max = getMarketConfig(current).payments.cart.maxItems;
  // Üyenin pazarı `/v1/me` ile gelir; gelmeden birleştirme de yapılmaz.
  const wanted: Cart['mode'] =
    status === 'signedOut'
      ? 'guest'
      : me
        ? me.market === current
          ? 'member'
          : 'other'
        : meFailed
          ? 'unavailable'
          : 'loading';
  const key = `${wanted}:${current}:${me?.id ?? ''}`;

  /** Sepetteki satırların kimlikleri (`cartRef`). */
  const [ids, setIds] = useState<ReadonlySet<string>>(new Set());
  const [synced, setSynced] = useState({ key: '', ok: true });
  const [attempt, setAttempt] = useState(0);
  const [welcome, setWelcome] = useState<CartWelcome | null>(null);
  const lines = useRef<readonly GuestLine[]>([]);
  const mergeFailed = useRef(false);
  const latest = useRef(key);
  latest.current = key;
  let mode = wanted;
  if (wanted !== 'unavailable') {
    if (synced.key !== key) mode = 'loading';
    else if (!synced.ok) mode = 'unavailable';
  }

  /** Önce cihaza yazar: yazılamayan ürün eklenmiş gibi görünmez. */
  const keepLines = useCallback(
    async (next: readonly GuestLine[]): Promise<CartError> => {
      try {
        await guestCartStore.write(current, next);
      } catch {
        return t('cart.notSaved');
      }
      lines.current = next;
      setIds(new Set(next.map(cartRef)));
      return null;
    },
    [current, t],
  );

  /** Sunucudaki sepetin ürünleri; ödeme bekleyenler dahil. */
  const readCount = useCallback(async (): Promise<boolean> => {
    const started = latest.current;
    const count = await api.request<CartCount>('/v1/cart/count');
    if (count.ok && latest.current === started) setIds(new Set(count.data.refs));
    return count.ok;
  }, [api]);

  const mergeStored = useCallback(async () => {
    const started = latest.current;
    const stored = await guestCartStore.read(current, max).catch(() => []);
    if (stored.length === 0 || latest.current !== started) return;
    const result = await api.request<{
      merged: readonly string[];
      skipped: number;
      full: readonly string[];
    }>('/v1/cart/merge', { method: 'POST', body: { items: stored } });
    mergeFailed.current = !result.ok;
    if (!result.ok) return;
    const { merged, skipped, full } = result.data;
    // Yazılamazsa sonraki açılışta yeniden birleşir; tekrarı zararsızdır.
    await guestCartStore
      .write(
        current,
        stored.filter((line) => full.includes(cartRef(line))),
      )
      .catch(() => undefined);
    if (latest.current !== started) return;
    // Uygulama her açıldığında "sepetiniz dolu" denmez: yalnızca girişte veya değişiklikte.
    if (merged.length + skipped > 0 || !restored) {
      setWelcome({ merged: merged.length, skipped, full: full.length });
    }
  }, [api, current, max, restored]);

  useEffect(() => {
    if (wanted === 'loading' || wanted === 'unavailable') return;
    let stopped = false;
    void (async () => {
      let ok = true;
      if (wanted === 'member') {
        lines.current = [];
        mergeFailed.current = false;
        await mergeStored();
        if (stopped) return;
        ok = await readCount();
      } else {
        // Cihaz deposu okunamazsa sepet boş açılır.
        const stored =
          wanted === 'guest' ? await guestCartStore.read(current, max).catch(() => []) : [];
        if (stopped) return;
        lines.current = stored;
        setIds(new Set(stored.map(cartRef)));
      }
      if (!stopped) setSynced({ key, ok });
    })();
    return () => {
      stopped = true;
    };
  }, [attempt, current, key, max, mergeStored, readCount, wanted]);

  const retry = useCallback(async () => {
    if (!me) return reloadMe();
    setSynced({ key: '', ok: true });
    setAttempt((n) => n + 1);
  }, [me, reloadMe]);

  useEffect(() => {
    if (mode !== 'unavailable') return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void retry();
    });
    return () => subscription.remove();
  }, [mode, retry]);

  const preview = useCallback(
    (items: readonly GuestLine[]) =>
      api.request<CartView>('/v1/cart/preview', { method: 'POST', auth: false, body: { items } }),
    [api],
  );

  const putAsGuest = useCallback(
    async (ref: string, quantity: number, how: 'add' | 'set'): Promise<CartError> => {
      const target = parseCartRef(ref);
      if (!target) return reasonText(t, 'payment.errors.listingUnavailable');
      const result = await preview([{ ...target, quantity: 1 }]);
      if (!result.ok) return result.error.message;
      const { stores, unavailable } = result.data;
      const put = guestPut(lines.current, stores[0]?.items[0] ?? unavailable[0], {
        ...target,
        quantity,
        mode: how,
        max,
      });
      if (!put.ok) return reasonText(t, put.reason, { max: put.max ?? 0 });
      return keepLines(put.lines);
    },
    [keepLines, max, preview, t],
  );

  const add = useCallback(
    async (ref: string, quantity: number): Promise<CartError> => {
      if (mode === 'guest') return putAsGuest(ref, quantity, 'add');
      const result = await api.request(`/v1/cart/items/${ref}`, {
        method: 'POST',
        body: { quantity },
      });
      if (!result.ok) return result.error.message;
      setIds((now) => new Set([...now, ref]));
      return null;
    },
    [api, mode, putAsGuest],
  );

  const setQuantity = useCallback(
    async (ref: string, quantity: number): Promise<CartError> => {
      if (mode === 'guest') return putAsGuest(ref, quantity, 'set');
      const result = await api.request(`/v1/cart/items/${ref}`, {
        method: 'PUT',
        body: { quantity },
      });
      return result.ok ? null : result.error.message;
    },
    [api, mode, putAsGuest],
  );

  const remove = useCallback(
    async (ref: string): Promise<CartError> => {
      if (mode === 'guest') return keepLines(putGuestLine(lines.current, ref, 0));
      const result = await api.request(`/v1/cart/items/${ref}`, { method: 'DELETE' });
      if (!result.ok) return result.error.message;
      setIds((now) => new Set([...now].filter((id) => id !== ref)));
      return null;
    },
    [api, keepLines, mode],
  );

  const recount = useCallback(async () => {
    if (mode === 'member') await readCount();
  }, [mode, readCount]);

  const load = useCallback(async (): Promise<CartLoad> => {
    if (mode === 'member' && mergeFailed.current) await mergeStored();
    // Ödeme, süre dolması veya başka cihaz sepeti değiştirmiş olabilir: sayaç da yenilenir.
    const [result] = await Promise.all([
      mode === 'guest' ? preview(lines.current) : api.request<CartView>('/v1/cart'),
      recount(),
    ]);
    if (!result.ok) return { ok: false, message: result.error.message };
    const dropped = result.data.dropped ?? [];
    if (mode === 'guest' && dropped.length > 0) {
      // Satıştan kalkan ürün cihazda kalırsa sayaçta ve ürün sınırında sayılmaya devam eder.
      await keepLines(lines.current.filter((line) => !dropped.includes(cartRef(line))));
    }
    return { ok: true, view: result.data };
  }, [api, keepLines, mergeStored, mode, preview, recount]);

  const dismissWelcome = useCallback(() => setWelcome(null), []);
  const value = useMemo<Cart>(
    () => ({
      count: ids.size,
      mode,
      has: (listingId) => [...ids].some((ref) => parseCartRef(ref)?.listingId === listingId),
      add,
      setQuantity,
      remove,
      load,
      recount,
      retry,
      welcome,
      dismissWelcome,
    }),
    [add, dismissWelcome, ids, load, mode, recount, remove, retry, setQuantity, welcome],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

/** Sağlayıcı yoksa (ör. tek ekran testleri) boş sepet. */
export function useCart(): Cart {
  return useContext(CartContext) ?? EMPTY;
}
