import type { FeeTable } from '@argus/config';
import { cache } from 'react';
import type { DisputeView } from '../lib/disputes';
import type { PlaceView } from '../lib/listing-api';
import {
  PUBLIC_ID,
  type Fulfillment,
  type QuoteResult,
  type DevPaymentSession,
  type HandoverCode,
  type OrderDetail,
  type OrderPage,
  type OrderRole,
} from '../lib/orders';
import type { OrderState } from '../lib/account-lists';
import { api, type ApiResult } from './api';
import { cachedPublic, PUBLIC_TTL } from './public-cache';

/** Sipariş okumaları (Faz 5f). Kimlikler marketi taşır (`tr_<uuid>`). */

const UUID = /^[0-9a-f-]{36}$/;

export async function loadOrders(
  role: OrderRole,
  cursor?: string,
  { q, state }: { readonly q?: string | undefined; readonly state?: OrderState | undefined } = {},
): Promise<OrderPage> {
  const params = new URLSearchParams({ role });
  if (q) params.set('q', q);
  if (state) params.set('state', state);
  if (cursor && UUID.test(cursor)) params.set('cursor', cursor);
  const result = await api<OrderPage>(`/v1/orders?${params.toString()}`);
  return result.ok ? result.data : { items: [], nextCursor: null };
}

/** Sırası kullanıcıda olan siparişler; okunamadıysa null. */
export async function loadWaitingOrders(): Promise<Readonly<Record<OrderRole, number>> | null> {
  const result = await api<Record<OrderRole, number>>('/v1/orders/waiting');
  return result.ok ? result.data : null;
}

export const loadOrder = cache(async (id: string): Promise<OrderDetail | null> => {
  if (!PUBLIC_ID.test(id)) return null;
  const result = await api<OrderDetail>(`/v1/orders/${id}`);
  return result.ok ? result.data : null;
});

/** Siparişin uyuşmazlığı (taraflara; kanıt adresleri kısa süreli imzalı). Yoksa null. */
export const loadDispute = cache(async (id: string): Promise<DisputeView | null> => {
  if (!PUBLIC_ID.test(id)) return null;
  const result = await api<DisputeView>(`/v1/orders/${id}/dispute`);
  return result.ok ? result.data : null;
});

/** Satıcının elden teslim kodu; yalnızca kod gösterilebilir durumdaysa. */
export async function loadHandoverCode(id: string): Promise<HandoverCode | null> {
  if (!PUBLIC_ID.test(id)) return null;
  const result = await api<HandoverCode>(`/v1/orders/${id}/handover-code`);
  return result.ok ? result.data : null;
}

/** Teslim adresindeki yerin üst yerleriyle adı (il › ilçe). */
export async function loadPlaceChain(id: string | undefined): Promise<readonly PlaceView[]> {
  if (!id || !UUID.test(id)) return [];
  const result = await cachedPublic<PlaceView[]>(`/v1/places/${id}/chain`, PUBLIC_TTL.places);
  return result.ok ? result.data : [];
}

/** Geliştirme ödeme oturumu; gerçek kuruluşta API 404 döner. */
export async function loadDevPayment(session: string): Promise<DevPaymentSession | null> {
  if (!/^[A-Za-z0-9_-]{8,120}$/.test(session)) return null;
  const result = await api<DevPaymentSession>(`/v1/dev/payments/${session}`, { auth: false });
  return result.ok ? result.data : null;
}

/** Ödeme sayfasının ilk tutar dökümü (hata da gösterilir: ör. satıcı hazır değil). */
/**
 * Marketin geçerli ücret tablosu (yapılandırma + yönetim panelindeki istisnalar, ADR-0042).
 * Okunamazsa null: çağıran yapılandırmadaki tabloyu kullanır.
 */
export const loadFeeTable = cache(async (): Promise<FeeTable | null> => {
  const result = await api<FeeTable>('/v1/fees', { auth: false });
  return result.ok ? result.data : null;
});

export async function loadQuote(
  listingId: string,
  offerId: string | undefined,
  fulfillment: Fulfillment,
  coupon?: string,
  variantId?: string,
): Promise<ApiResult<QuoteResult>> {
  return api<QuoteResult>('/v1/orders/quote', {
    method: 'POST',
    body: {
      listingId,
      fulfillment,
      ...(variantId ? { variantId } : {}),
      ...(offerId ? { offerId } : {}),
      ...(coupon ? { coupon } : {}),
    },
  });
}
