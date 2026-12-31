import { cartRef } from '@argus/types';
import { cache } from 'react';
import type { CartCount, CartView, CheckoutGroupView } from '../lib/cart';
import { PUBLIC_ID } from '../lib/orders';
import { api } from './api';
import { readGuestCart } from './guest-cart';
import { signedInUser } from './session';

/** Sepet okumaları (giydirme d2). Sepet kullanıcının kendi marketindedir. */

export const loadCart = cache(async (coupon?: string): Promise<CartView | null> => {
  const result = await api<CartView>(`/v1/cart${coupon ? `?coupon=${coupon}` : ''}`);
  return result.ok ? result.data : null;
});

/** Ziyaretçinin çerezindeki ürünler, hesaplı sepetle aynı görünümde (giydirme d5). */
export const loadGuestCart = cache(async (): Promise<CartView | null> => {
  const result = await api<CartView>('/v1/cart/preview', {
    method: 'POST',
    auth: false,
    body: { items: await readGuestCart() },
  });
  return result.ok ? result.data : null;
});

/**
 * Üst şeritteki sayaç ve ilan sayfasındaki "sepette" bilgisi; girişsizde çerezden. Oturum bilgisi
 * geçici olarak alınamazsa boş: üye ziyaretçi sayılmaz.
 */
export const loadCartCount = cache(async (): Promise<CartCount> => {
  const empty = { count: 0, listingIds: [], refs: [] };
  const user = await signedInUser().catch(() => undefined);
  if (user === undefined) return empty;
  if (user === null) {
    const lines = await readGuestCart();
    return {
      count: lines.length,
      listingIds: [...new Set(lines.map((line) => line.listingId))],
      refs: lines.map(cartRef),
    };
  }
  const result = await api<CartCount>('/v1/cart/count');
  return result.ok ? result.data : empty;
});

export const loadCheckoutGroup = cache(async (id: string): Promise<CheckoutGroupView | null> => {
  if (!PUBLIC_ID.test(id)) return null;
  const result = await api<CheckoutGroupView>(`/v1/checkouts/${id}`);
  return result.ok ? result.data : null;
});
