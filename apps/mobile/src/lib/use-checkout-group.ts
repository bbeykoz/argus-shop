import { openBrowserAsync } from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import type { CheckoutGroupView } from './api/cart-types';
import { useCart } from './cart';
import { safeRedirectUrl } from './orders';
import { useSession } from './session';

/** Ödeme sonucu kuruluşun bildirimiyle birkaç saniye geç gelebilir: kısa süre yeniden sorulur. */
const POLL_MS = 4_000;
const POLL_LIMIT = 10;
const UNSETTLED: readonly string[] = ['PENDING', 'PROCESSING'];

/**
 * Birlikte ödenen siparişler (ADR-0100). Ödeme kuruluşunun sayfası kapanınca durum yeniden
 * okunur; satıcı ayrıldıysa (409) toplam değişmiştir, alıcı yeni tutarı görüp yeniden onaylar.
 *
 * `watch`: Android'de tarayıcı açılır açılmaz döner, kapandığı bildirilmez; bu yüzden uygulama öne
 * gelince de okunur ve sonuç belli olana kadar kısa süre yeniden sorulur.
 */
export function useCheckoutGroup(id: string, { watch = false }: { readonly watch?: boolean } = {}) {
  const { api } = useSession();
  const [group, setGroup] = useState<CheckoutGroupView | null>(null);
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null);
  const [polls, setPolls] = useState(0);
  const { recount } = useCart();
  const [busy, setBusy] = useState<'pay' | 'cancel' | null>(null);
  const alive = useRef(true);
  const path = `/v1/checkouts/${encodeURIComponent(id)}`;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    const result = await api.request<CheckoutGroupView>(path);
    if (!alive.current) return;
    if (result.ok) {
      setGroup(result.data);
      setError(null);
    } else setError({ message: result.error.message, notFound: result.error.status === 404 });
  }, [api, path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const status = group?.status;
  // Ödenen ürünler sepetten düşer, vazgeçilenler döner: üstteki sayaç da yenilenir.
  useEffect(() => {
    if (status) void recount();
  }, [recount, status]);

  useEffect(() => {
    if (!watch) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setPolls(0);
      void reload();
    });
    return () => subscription.remove();
  }, [reload, watch]);

  // Arka plan sorgusu: başarısız olursa ekrana hata yazmaz, sıradaki dener.
  useEffect(() => {
    if (!watch || !status || !UNSETTLED.includes(status) || polls >= POLL_LIMIT) return;
    const timer = setTimeout(() => {
      void api.request<CheckoutGroupView>(path).then((result) => {
        if (!alive.current) return;
        if (result.ok) setGroup(result.data);
        setPolls((n) => n + 1);
      });
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [api, path, polls, status, watch]);

  const pay = async () => {
    setBusy('pay');
    setPolls(0);
    setError(null);
    const result = await api.request<{ redirectUrl: string }>(`${path}/pay`, { method: 'POST' });
    const url = result.ok ? safeRedirectUrl(result.data.redirectUrl) : null;
    if (url) await openBrowserAsync(url);
    if (!alive.current) return;
    await reload();
    if (!alive.current) return;
    if (!result.ok) setError({ message: result.error.message, notFound: false });
    setBusy(null);
  };

  /** Ürünler sepete döner. Başarılıysa `true`. */
  const cancel = async (): Promise<boolean> => {
    setBusy('cancel');
    setError(null);
    const result = await api.request(`${path}/cancel`, { method: 'POST' });
    if (!alive.current) return false;
    setBusy(null);
    if (!result.ok) {
      await reload();
      if (alive.current) setError({ message: result.error.message, notFound: false });
    }
    return result.ok;
  };

  return { group, error, busy, reload, pay, cancel };
}
