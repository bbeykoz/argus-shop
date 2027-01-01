'use server';

import type { FormState } from '@argus/bff';
import { getMarketConfig } from '@argus/config';
import {
  cartRef,
  guestPut,
  parseCartRef,
  putGuestLine,
  SessionUnavailableError,
  type Locale,
} from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import type { CartCount, CartView, CheckoutGroupView } from '../../lib/cart';
import { couponParam } from '../../lib/coupons';
import { PUBLIC_ID, safeRedirectUrl } from '../../lib/orders';
import { readAddress } from '../address-form';
import { rememberAddress } from '../addresses';
import { api } from '../api';
import { pageContext } from '../context';
import { failure, refreshPages, success } from '../form';
import { readGuestCart, writeGuestCart } from '../guest-cart';
import { signedInUser } from '../session';

/** Sepet işlemleri (giydirme d2, ADR-0100). Fiyat ve stok API'de denetlenir. */

const KEY = /^[A-Za-z0-9_-]{8,120}$/;

async function invalid<T>(): Promise<FormState<T>> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

/**
 * Sepet çerezde mi hesapta mı. Oturum bilgisi geçici olarak alınamazsa ikisi de değil: üyenin
 * işlemi sessizce ziyaretçi çerezine yazılmaz, "tekrar deneyin" gösterilir.
 */
async function cartOwner(): Promise<'guest' | 'member' | 'unknown'> {
  try {
    return (await signedInUser()) ? 'member' : 'guest';
  } catch (error) {
    if (error instanceof SessionUnavailableError) return 'unknown';
    throw error;
  }
}

async function unavailable<T>(): Promise<FormState<T>> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.unavailable') };
}

async function counted(): Promise<FormState<number>> {
  const result = await api<CartCount>('/v1/cart/count');
  return result.ok ? success(undefined, result.data.count) : failure(result.error);
}

/**
 * Girişsiz sepet (giydirme d5): ürün API'nin önizlemesinden geçer, sonra çereze yazılır. `add`
 * sepettekinin üstüne ekler, `set` adedi yazar; ikisi de alınabilir en çok adette durur.
 */
async function putAsGuest(
  target: { readonly listingId: string; readonly variantId?: string },
  quantity: number,
  mode: 'add' | 'set',
): Promise<FormState<number>> {
  const result = await api<CartView>('/v1/cart/preview', {
    method: 'POST',
    auth: false,
    body: { items: [{ ...target, quantity: 1 }] },
  });
  if (!result.ok) return failure(result.error);
  const { stores, unavailable } = result.data;
  const put = guestPut(await readGuestCart(), stores[0]?.items[0] ?? unavailable[0], {
    ...target,
    quantity,
    mode,
    max: getMarketConfig((await pageContext()).market).payments.cart.maxItems,
  });
  if (!put.ok) {
    const t = await getTranslations();
    const key = t.has(put.reason as never) ? put.reason : 'payment.errors.listingUnavailable';
    return { status: 'error', message: t(key as never, { max: put.max ?? 0 } as never) };
  }
  await writeGuestCart(put.lines);
  return success(undefined, put.lines.length);
}

/**
 * İlan sayfasından ekler; `ref` ilan ya da ilan ve seçeneğidir (`cartRef`, ADR-0138). Sayfa
 * yeniden çizilmez: düğme ve sayaç sonucu kendisi gösterir.
 */
export async function addToCartAction(ref: string, quantity = 1): Promise<FormState<number>> {
  const target = parseCartRef(ref);
  if (!target || !Number.isInteger(quantity) || quantity < 1) return invalid();
  const owner = await cartOwner();
  if (owner === 'unknown') return unavailable();
  if (owner === 'guest') return putAsGuest(target, quantity, 'add');
  const result = await api<{ count: number }>(`/v1/cart/items/${ref}`, {
    method: 'POST',
    body: { quantity },
  });
  return result.ok ? success(undefined, result.data.count) : failure(result.error);
}

export interface ManyAdded {
  readonly count: number;
  readonly added: readonly string[];
  readonly failed: readonly { readonly ref: string; readonly message: string }[];
}

/** Bir kerede eklenebilecek ürün (paket kurucu). */
const MANY_MAX = 10;

/**
 * Paketi sepete ekler: ürünler sırayla, her biri kendi denetimiyle. Biri alınamıyorsa diğerleri
 * yine eklenir ve nedeni döner. Sepette zaten olan satırın adedi artar.
 */
export async function addManyToCartAction(refs: readonly string[]): Promise<FormState<ManyAdded>> {
  if (refs.length === 0 || refs.length > MANY_MAX) return invalid();
  const added: string[] = [];
  const failed: { ref: string; message: string }[] = [];
  let count = 0;
  for (const ref of refs) {
    const result = await addToCartAction(ref);
    if (result.status === 'success' && result.data !== undefined) {
      added.push(ref);
      count = result.data;
    } else {
      failed.push({ ref, message: result.message ?? '' });
    }
  }
  return added.length > 0
    ? success(undefined, { count, added, failed })
    : {
        status: 'error',
        ...(failed[0]?.message ? { message: failed[0].message } : {}),
      };
}

export async function removeFromCartAction(ref: string): Promise<FormState<number>> {
  if (!parseCartRef(ref)) return invalid();
  const owner = await cartOwner();
  if (owner === 'unknown') return unavailable();
  if (owner === 'guest') {
    const next = putGuestLine(await readGuestCart(), ref, 0);
    await writeGuestCart(next);
    refreshPages();
    return success(undefined, next.length);
  }
  const result = await api(`/v1/cart/items/${ref}`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  return counted();
}

/**
 * Ziyaretçinin satıştan kalkan ürünlerini çerezden siler; yoksa sayaçta ve ürün sınırında
 * sayılmaya devam ederdi. Sepet sayfası açılınca bir kez çağrılır.
 */
export async function forgetDroppedAction(ids: readonly string[]): Promise<FormState<number>> {
  const dropped = new Set(ids);
  const next = (await readGuestCart()).filter((line) => !dropped.has(cartRef(line)));
  await writeGuestCart(next);
  return success(undefined, next.length);
}

export async function setCartQuantityAction(
  ref: string,
  quantity: number,
): Promise<FormState<number>> {
  const target = parseCartRef(ref);
  if (!target || !Number.isInteger(quantity) || quantity < 1) return invalid();
  const owner = await cartOwner();
  if (owner === 'unknown') return unavailable();
  if (owner === 'guest') {
    const written = await putAsGuest(target, quantity, 'set');
    refreshPages();
    return written;
  }
  const result = await api(`/v1/cart/items/${ref}`, { method: 'PUT', body: { quantity } });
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
  const coupon = couponParam(String(form.get('coupon') ?? ''));
  const needsAddress = form.get('needsAddress') === '1';
  const result = await api<{
    group: CheckoutGroupView;
    checkout: { redirectUrl: string } | null;
  }>('/v1/cart/checkout', {
    method: 'POST',
    headers: { 'Idempotency-Key': key },
    body: {
      expectedTotalMinor,
      ...(coupon ? { coupon } : {}),
      ...(needsAddress ? { address } : {}),
    },
  });
  if (!result.ok) {
    if (result.error.status === 409) refreshPages();
    return failure(result.error, values);
  }
  if (needsAddress && values.saveAddress) await rememberAddress(address);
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
