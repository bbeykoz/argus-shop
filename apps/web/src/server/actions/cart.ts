'use server';

import type { FormState } from '@argus/bff';
import type { Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import type { CartCount, CheckoutGroupView } from '../../lib/cart';
import { isUuid } from '../../lib/listing-api';
import { PUBLIC_ID, safeRedirectUrl } from '../../lib/orders';
import { readAddress } from '../address-form';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';

/** Sepet işlemleri (giydirme d2, ADR-0100). Fiyat ve stok API'de denetlenir. */

const KEY = /^[A-Za-z0-9_-]{8,120}$/;

async function invalid<T>(): Promise<FormState<T>> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

async function counted(): Promise<FormState<number>> {
  const result = await api<CartCount>('/v1/cart/count');
  return result.ok ? success(undefined, result.data.count) : failure(result.error);
}

/** İlan sayfasından ekler. Sayfa yeniden çizilmez: düğme ve sayaç sonucu kendisi gösterir. */
export async function addToCartAction(listingId: string, quantity = 1): Promise<FormState<number>> {
  if (!isUuid(listingId) || !Number.isInteger(quantity) || quantity < 1) return invalid();
  const result = await api<{ count: number }>(`/v1/cart/items/${listingId}`, {
    method: 'POST',
    body: { quantity },
  });
  return result.ok ? success(undefined, result.data.count) : failure(result.error);
}

export async function removeFromCartAction(listingId: string): Promise<FormState<number>> {
  if (!isUuid(listingId)) return invalid();
  const result = await api(`/v1/cart/items/${listingId}`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  return counted();
}

export async function setCartQuantityAction(
  listingId: string,
  quantity: number,
): Promise<FormState<number>> {
  if (!isUuid(listingId) || !Number.isInteger(quantity) || quantity < 1) return invalid();
  const result = await api(`/v1/cart/items/${listingId}`, { method: 'PUT', body: { quantity } });
  refreshPages();
  return result.ok ? counted() : failure(result.error);
}

async function groupPath(id: string): Promise<string> {
  const locale = (await getLocale()) as Locale;
  return getPathname({ href: { pathname: '/cart/order/[id]', params: { id } }, locale });
}

/**
 * Sepeti siparişe çevirir ve ödeme kuruluşunun sayfasına gönderir. Alıcının gördüğü toplam
 * gönderilir; değiştiyse sipariş açılmaz, sayfa güncel sepetle yeniden çizilir.
 */
export async function cartCheckoutAction(_: FormState, form: FormData): Promise<FormState> {
  const key = String(form.get('idempotencyKey') ?? '');
  const expectedTotalMinor = Number(form.get('expectedTotalMinor'));
  if (!KEY.test(key) || !Number.isInteger(expectedTotalMinor)) return invalid();
  const { values, address } = readAddress(form);
  const result = await api<{
    group: CheckoutGroupView;
    checkout: { redirectUrl: string } | null;
  }>('/v1/cart/checkout', {
    method: 'POST',
    headers: { 'Idempotency-Key': key },
    body: {
      expectedTotalMinor,
      ...(form.get('needsAddress') === '1' ? { address } : {}),
    },
  });
  if (!result.ok) {
    if (result.error.status === 409) refreshPages();
    return failure(result.error, values);
  }
  refreshPages();
  const target = result.data.checkout ? safeRedirectUrl(result.data.checkout.redirectUrl) : null;
  redirect(target ?? (await groupPath(result.data.group.id)));
}

/** Ödenmemiş sepetin ödeme sayfasını yeniden açar. */
export async function payCheckoutAction(id: string): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const result = await api<{ redirectUrl: string }>(`/v1/checkouts/${id}/pay`, { method: 'POST' });
  if (!result.ok) {
    // Satıcı ayrıldıysa toplam değişti: sayfa yeni tutarla çizilir, alıcı yeniden onaylar.
    if (result.error.status === 409) refreshPages();
    return failure(result.error);
  }
  const target = safeRedirectUrl(result.data.redirectUrl);
  if (!target) return invalid();
  redirect(target);
}

/** Ödenmemiş sepetten vazgeçer ve ürünlerin döndüğü sepeti açar. */
export async function cancelCheckoutAction(id: string): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const result = await api(`/v1/checkouts/${id}/cancel`, { method: 'POST' });
  refreshPages();
  if (!result.ok) return failure(result.error);
  redirect(getPathname({ href: '/cart', locale: (await getLocale()) as Locale }));
}
