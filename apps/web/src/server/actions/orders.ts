'use server';

import type { Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import type { FormState } from '@argus/bff';
import { getPathname } from '../../i18n/navigation';
import { zonedDateTime } from '../../lib/appointment';
import { couponParam } from '../../lib/coupons';
import { isUuid } from '../../lib/listing-api';
import {
  normalizeHandoverCode,
  PUBLIC_ID,
  safeRedirectUrl,
  type CreatedOrder,
  type DevPaymentSession,
  type Fulfillment,
  type QuoteResult,
} from '../../lib/orders';
import { readAddress } from '../address-form';
import { rememberAddress } from '../addresses';
import { api } from '../api';
import { pageContext } from '../context';
import { failure, refreshPages, success } from '../form';
import { loadDevPayment } from '../orders';

/** Sipariş işlemleri (Faz 5f, ADR-0032/0033). API hataları isteğin dilinde döner. */

const KEY = /^[A-Za-z0-9_-]{8,120}$/;
const FULFILLMENTS: readonly Fulfillment[] = [
  'SHIPPING',
  'PICKUP',
  'CASH_ON_DELIVERY',
  'DIGITAL',
  'DEPOSIT',
];
/** Adres istemeyen teslim şekilleri (elden, dijital, kapora). */
const NO_ADDRESS: readonly Fulfillment[] = ['PICKUP', 'DIGITAL', 'DEPOSIT'];
const APPOINTMENT_KINDS = ['NOTARY', 'LAND_REGISTRY'] as const;
/** Adet: yalnızca dijitalde 1'den fazla olabilir (üst sınırı API denetler). */
const quantityOf = (raw: string): number | null =>
  /^\d{1,3}$/.test(raw) && Number(raw) >= 1 ? Number(raw) : null;

async function invalid<T>(): Promise<FormState<T>> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

async function orderPath(id: string): Promise<string> {
  const locale = (await getLocale()) as Locale;
  return getPathname({ href: { pathname: '/account/orders/[id]', params: { id } }, locale });
}

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
const fulfillmentOf = (value: string): Fulfillment | null =>
  (FULFILLMENTS as readonly string[]).includes(value) ? (value as Fulfillment) : null;

/** Satın alınan ürün: ilan, varsa seçeneği (ADR-0138) ve kabul edilen teklif. */
export interface OrderTarget {
  readonly listingId: string;
  readonly variantId?: string;
  readonly offerId?: string;
}
const targetOf = ({ listingId, variantId, offerId }: OrderTarget) =>
  isUuid(listingId) &&
  (variantId === undefined || isUuid(variantId)) &&
  (offerId === undefined || PUBLIC_ID.test(offerId))
    ? { listingId, ...(variantId ? { variantId } : {}), ...(offerId ? { offerId } : {}) }
    : null;

/** Tutar dökümü: ödeme sayfasındaki tutar API'nin hesabıdır (istemcide hesaplanmaz). */
export async function quoteOrderAction(
  wanted: OrderTarget,
  fulfillment: Fulfillment,
  quantity = 1,
  rawCoupon?: string,
): Promise<FormState<QuoteResult>> {
  const target = targetOf(wanted);
  if (!target) return invalid();
  if (!FULFILLMENTS.includes(fulfillment) || quantityOf(String(quantity)) === null)
    return invalid();
  const coupon = couponParam(rawCoupon);
  const result = await api<QuoteResult>('/v1/orders/quote', {
    method: 'POST',
    body: {
      ...target,
      fulfillment,
      ...(quantity > 1 ? { quantity } : {}),
      ...(coupon ? { coupon } : {}),
    },
  });
  return result.ok ? success(undefined, result.data) : failure(result.error);
}

/**
 * Siparişi açar ve ödeme kuruluşunun sayfasına yönlendirir (kapıda ödemede sipariş sayfasına).
 * `Idempotency-Key` sayfa açılırken üretilir: çift tıklama veya yeniden gönderim tek sipariş.
 */
export async function createOrderAction(
  wanted: OrderTarget,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const item = targetOf(wanted);
  if (!item) return invalid();
  const key = text(form, 'idempotencyKey');
  const fulfillment = fulfillmentOf(text(form, 'fulfillment'));
  if (!KEY.test(key) || !fulfillment) return invalid();
  const { values, address } = readAddress(form);
  values.fulfillment = fulfillment;
  const digital = fulfillment === 'DIGITAL';
  const quantity = quantityOf(text(form, 'quantity') || '1');
  const buyerNote = text(form, 'buyerNote');
  const coupon = couponParam(text(form, 'coupon'));
  if (quantity === null) return invalid();
  values.buyerNote = buyerNote;
  const result = await api<CreatedOrder>('/v1/orders', {
    method: 'POST',
    headers: { 'Idempotency-Key': key },
    body: {
      ...item,
      fulfillment,
      ...(NO_ADDRESS.includes(fulfillment) ? {} : { address }),
      ...(quantity > 1 ? { quantity } : {}),
      ...(digital && buyerNote ? { buyerNote } : {}),
      ...(coupon ? { coupon } : {}),
    },
  });
  if (!result.ok) return failure(result.error, values);
  if (values.saveAddress && !NO_ADDRESS.includes(fulfillment)) await rememberAddress(address);
  refreshPages();
  const target = result.data.checkout ? safeRedirectUrl(result.data.checkout.redirectUrl) : null;
  redirect(target ?? (await orderPath(result.data.order.id)));
}

/** Ödenmemiş siparişin ödeme sayfasını yeniden açar. */
export async function payOrderAction(id: string): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const result = await api<{ redirectUrl: string }>(`/v1/orders/${id}/pay`, { method: 'POST' });
  if (!result.ok) return failure(result.error);
  const target = safeRedirectUrl(result.data.redirectUrl);
  if (!target) return invalid();
  redirect(target);
}

/** Onay, iptal veya kaporada alıcının vazgeçmesi (kapora satıcıya geçer). */
export async function orderActAction(
  id: string,
  action: 'approve' | 'cancel' | 'forfeit' | 'abandon',
): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const path = action === 'forfeit' ? 'deposit/forfeit' : action;
  const result = await api(`/v1/orders/${id}/${path}`, { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  return success();
}

/** Satıcı kargolar: platform gönderi kodu veya elle takip numarası. */
export async function shipOrderAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const mode = text(form, 'mode') === 'MANUAL' ? 'MANUAL' : 'PLATFORM';
  const carrier = text(form, 'carrier');
  const trackingNumber = text(form, 'trackingNumber');
  const result = await api(`/v1/orders/${id}/shipment`, {
    method: 'POST',
    body: mode === 'MANUAL' ? { mode, carrier, trackingNumber } : { mode, carrier },
  });
  if (!result.ok) return failure(result.error, { mode, carrier, trackingNumber });
  refreshPages();
  return success();
}

/** Satıcı yeni elden teslim kodu üretir (eski kod geçersiz, denemeler sıfırlanır). */
export async function rotateHandoverAction(id: string): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const result = await api(`/v1/orders/${id}/handover-code/rotate`, { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  return success();
}

/** Alıcı satıcının kodunu girer veya QR'ı okutur: teslim tamamlanır. */
export async function handoverAction(id: string, _: FormState, form: FormData): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const raw = text(form, 'code');
  const code = normalizeHandoverCode(raw);
  if (!code) {
    const t = await getTranslations('web.orders');
    return { status: 'error', fields: { code: t('handover.invalidCode') }, values: { code: raw } };
  }
  const result = await api(`/v1/orders/${id}/handover`, { method: 'POST', body: { code } });
  if (!result.ok) return failure(result.error, { code: raw });
  refreshPages();
  return success();
}

/** Geliştirme ödeme sayfası: sonuç imzalı bildirim olarak işlenir, sipariş sayfasına dönülür. */
export async function completeDevPaymentAction(
  session: string,
  outcome: 'success' | 'failure',
): Promise<FormState> {
  const current = await loadDevPayment(session);
  if (!current) return invalid();
  const result = await api<{ status: DevPaymentSession['status'] }>(
    `/v1/dev/payments/${session}/complete`,
    {
      method: 'POST',
      auth: false,
      body: { outcome },
    },
  );
  if (!result.ok) return failure(result.error);
  refreshPages();
  const status = { SUCCEEDED: 'paid', FAILED: 'failed', PENDING: 'pending' }[result.data.status];
  if (current.purpose === 'store') {
    const locale = (await getLocale()) as Locale;
    redirect(`${getPathname({ href: '/account/store', locale })}?subscribed=${status}`);
  }
  if (current.purpose === 'promotion' && current.listingId) {
    const locale = (await getLocale()) as Locale;
    const path = getPathname({
      href: { pathname: '/account/listings/[id]/promote', params: { id: current.listingId } },
      locale,
    });
    redirect(`${path}?promoted=${status}`);
  }
  if (current.purpose === 'cart' && current.groupId) {
    const locale = (await getLocale()) as Locale;
    redirect(
      getPathname({
        href: { pathname: '/cart/order/[id]', params: { id: current.groupId } },
        locale,
      }),
    );
  }
  redirect(await orderPath(current.orderId!));
}

/**
 * Kapora randevusu (Faz 8h): satıcı noter veya tapu randevusunu girer ya da değiştirir. Tarih
 * market saat dilimindeki duvar saatidir; API'ye UTC gider.
 */
export async function appointmentAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const values = { at: text(form, 'at'), kind: text(form, 'kind'), note: text(form, 'note') };
  const { config } = await pageContext();
  const at = zonedDateTime(values.at, config.timeZone);
  const kind = APPOINTMENT_KINDS.find((k) => k === values.kind);
  if (!at || !kind) {
    const t = await getTranslations('web.orders.appointment');
    return {
      status: 'error',
      fields: at ? { kind: t('kindRequired') } : { at: t('atRequired') },
      values,
    };
  }
  const result = await api(`/v1/orders/${id}/appointment`, {
    method: 'PUT',
    body: { at: at.toISOString(), kind, note: values.note },
  });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  return success();
}
