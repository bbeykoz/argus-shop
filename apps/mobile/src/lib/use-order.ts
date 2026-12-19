import { openBrowserAsync } from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CheckoutStart, HandoverCode, OrderDetail, ShipmentInput } from './api/order-types';
import { safeRedirectUrl, type ActKind } from './orders';
import { useSession } from './session';

type Load =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly message: string; readonly notFound: boolean }
  | { readonly status: 'ready'; readonly order: OrderDetail };

export type OrderBusy = 'approve' | 'cancel' | 'pay' | 'ship' | 'handover' | 'rotate' | null;

const path = (id: string) => `/v1/orders/${encodeURIComponent(id)}`;

/**
 * Sipariş ayrıntısı ve işlemleri (ADR-0075). Her işlemden sonra ayrıntı yeniden yüklenir (durum,
 * işlemler ve süreler sunucudan). Ödeme kuruluşunun sayfası uygulama içi tarayıcıda açılır; kapanınca
 * sipariş tazelenir (ödeme sonucu kuruluşun bildirimiyle gelir).
 */
export function useOrder(id: string) {
  const { api } = useSession();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<OrderBusy>(null);
  const [code, setCode] = useState<HandoverCode | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const reload = useCallback(async () => {
    const result = await api.request<OrderDetail>(path(id));
    if (!alive.current) return;
    if (!result.ok) {
      setLoad((current) =>
        current.status === 'ready'
          ? current
          : {
              status: 'error',
              message: result.error.message,
              notFound: result.error.status === 404,
            },
      );
      return;
    }
    setLoad({ status: 'ready', order: result.data });
    if (result.data.actions.includes('handoverCode')) {
      const shown = await api.request<HandoverCode>(`${path(id)}/handover-code`);
      if (alive.current && shown.ok) setCode(shown.data);
    } else {
      setCode(null);
    }
  }, [api, id]);

  useEffect(() => {
    setLoad({ status: 'loading' });
    void reload();
  }, [reload]);

  /** İşlemi çalıştırır; başarılıysa ayrıntıyı yeniler. Hata mesajı ekranda gösterilir. */
  const run = useCallback(
    async <T>(
      kind: Exclude<OrderBusy, null>,
      request: () => Promise<{ ok: true; data: T } | { ok: false; error: { message: string } }>,
    ): Promise<T | null> => {
      setBusy(kind);
      setError(null);
      const result = await request();
      if (!alive.current) return null;
      setBusy(null);
      if (!result.ok) {
        setError(result.error.message);
        return null;
      }
      await reload();
      return result.data;
    },
    [reload],
  );

  const act = (kind: ActKind) =>
    run(kind, () => api.request(`${path(id)}/${kind}`, { method: 'POST' }));

  const ship = (input: ShipmentInput) =>
    run('ship', () => api.request(`${path(id)}/shipment`, { method: 'POST', body: input }));

  const handover = (value: string) =>
    run('handover', () =>
      api.request(`${path(id)}/handover`, { method: 'POST', body: { code: value } }),
    );

  const rotate = async () => {
    const next = await run('rotate', () =>
      api.request<HandoverCode>(`${path(id)}/handover-code/rotate`, { method: 'POST' }),
    );
    if (next && alive.current) setCode(next);
  };

  /** Ödeme kuruluşunun güvenli sayfası (3D Secure); kart bilgisi uygulamaya girmez. */
  const pay = async () => {
    setBusy('pay');
    setError(null);
    const result = await api.request<CheckoutStart>(`${path(id)}/pay`, {
      method: 'POST',
    });
    if (!alive.current) return;
    const url = result.ok ? safeRedirectUrl(result.data.redirectUrl) : null;
    if (!result.ok || !url) {
      setBusy(null);
      setError(result.ok ? null : result.error.message);
      return;
    }
    await openBrowserAsync(url);
    if (!alive.current) return;
    setBusy(null);
    await reload();
  };

  return {
    load,
    order: load.status === 'ready' ? load.order : null,
    code,
    error,
    busy,
    reload,
    act,
    ship,
    handover,
    rotate,
    pay,
    clearError: () => setError(null),
  };
}
