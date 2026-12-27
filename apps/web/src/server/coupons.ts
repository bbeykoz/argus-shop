import { cache } from 'react';
import type { CouponView, StoreCoupons } from '../lib/coupons';
import { STORE_SLUG } from '../lib/stores';
import { api } from './api';
import { currentUser } from './session';

/** Kupon okumaları (rakip 2, ADR-0119). Kupon alınamazsa sayfa kuponsuz açılır. */

export const loadStoreCoupons = cache(async (slug: string): Promise<readonly CouponView[]> => {
  if (!STORE_SLUG.test(slug)) return [];
  const result = await api<{ items: CouponView[] }>(`/v1/coupons?store=${slug}`, { auth: false });
  return result.ok ? result.data.items : [];
});

/** Kişiye özel, Argus'un ve takip edilen mağazaların kuponları; girişsizde istek atılmaz. */
export const loadMyCoupons = cache(async (): Promise<readonly CouponView[]> => {
  if (!(await currentUser())) return [];
  const result = await api<{ items: CouponView[] }>('/v1/coupons/mine');
  return result.ok ? result.data.items : [];
});

export async function loadManagedCoupons(): Promise<StoreCoupons | null> {
  const result = await api<StoreCoupons>('/v1/me/coupons');
  return result.ok ? result.data : null;
}
