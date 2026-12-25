import { openBrowserAsync } from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CheckoutGroupView } from './api/cart-types';
import { safeRedirectUrl } from './orders';
import { useSession } from './session';

/**
 * Birlikte ödenen siparişler (ADR-0100). Ödeme kuruluşunun sayfası kapanınca durum yeniden
 * okunur; satıcı ayrıldıysa (409) toplam değişmiştir, alıcı yeni tutarı görüp yeniden onaylar.
 */
export function useCheckoutGroup(id: string) {
  const { api } = useSession();
  const [group, setGroup] = useState<CheckoutGroupView | null>(null);
  const [error, setError] = useState<{ message: string; notFound: boolean } | null>(null);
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
    if (result.ok) setGroup(result.data);
    else setError({ message: result.error.message, notFound: result.error.status === 404 });
  }, [api, path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const pay = async () => {
    setBusy('pay');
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
      setError({ message: result.error.message, notFound: false });
      await reload();
    }
    return result.ok;
  };

  return { group, error, busy, reload, pay, cancel };
}
