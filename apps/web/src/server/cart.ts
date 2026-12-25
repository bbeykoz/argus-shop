import { cache } from 'react';
import type { CartCount, CartView, CheckoutGroupView } from '../lib/cart';
import { PUBLIC_ID } from '../lib/orders';
import { api } from './api';
import { currentUser } from './session';

/** Sepet okumaları (giydirme d2). Sepet kullanıcının kendi marketindedir. */

export const loadCart = cache(async (): Promise<CartView | null> => {
  const result = await api<CartView>('/v1/cart');
  return result.ok ? result.data : null;
});

/** Üst şeritteki sayaç ve ilan sayfasındaki "sepette" bilgisi (girişsizde boş). */
export const loadCartCount = cache(async (): Promise<CartCount> => {
  const empty = { count: 0, listingIds: [] };
  if (!(await currentUser())) return empty;
  const result = await api<CartCount>('/v1/cart/count');
  return result.ok ? result.data : empty;
});

export const loadCheckoutGroup = cache(async (id: string): Promise<CheckoutGroupView | null> => {
  if (!PUBLIC_ID.test(id)) return null;
  const result = await api<CheckoutGroupView>(`/v1/checkouts/${id}`);
  return result.ok ? result.data : null;
});
