import { getMarketConfig } from '@argus/config';
import { cartRef, parseGuestCart, type GuestLine } from '@argus/types';
import { cookies } from 'next/headers';
import { serverEnv } from '../env';
import {
  guestCartCookie,
  guestCartCookieName,
  MERGE_NOTICE_COOKIE,
  MERGE_NOTICE_SECONDS,
  mergeNotice,
} from '../lib/guest-cart';
import { api } from './api';
import { pageContext } from './context';
import type { Me } from './session';

/** Girişsiz sepetin çerezi (giydirme d5). Yazma yalnızca sunucu eyleminde yapılır. */

export async function readGuestCart(): Promise<GuestLine[]> {
  const { market } = await pageContext();
  const value = (await cookies()).get(guestCartCookieName(serverEnv().cookieSecure))?.value;
  return parseGuestCart(value, getMarketConfig(market).payments.cart.maxItems);
}

export async function writeGuestCart(lines: readonly GuestLine[]): Promise<void> {
  const cookie = guestCartCookie(lines, serverEnv().cookieSecure);
  (await cookies()).set(cookie.name, cookie.value, cookie.options);
}

/**
 * Girişten hemen sonra: çerezdeki ürünler hesabın sepetine katılır ve çerezden silinir. Hesabın
 * sepeti dolduğu için giremeyenler çerezde kalır. Girişi asla durdurmaz: başka pazarın hesabında
 * veya hata olunca çerez olduğu gibi kalır.
 */
export async function mergeGuestCart(): Promise<void> {
  const items = await readGuestCart();
  if (items.length === 0) return;
  const { market } = await pageContext();
  const me = await api<Me>('/v1/me');
  if (!me.ok || me.data.market !== market) return;
  const result = await api<{
    merged: readonly string[];
    skipped: number;
    full: readonly string[];
  }>('/v1/cart/merge', { method: 'POST', body: { items } });
  if (!result.ok) return;
  const { merged, skipped, full } = result.data;
  await writeGuestCart(items.filter((line) => full.includes(cartRef(line))));
  (await cookies()).set(
    MERGE_NOTICE_COOKIE,
    mergeNotice(merged.length, skipped, full.length),
    // Tarayıcı gösterdikten sonra siler; içinde yalnızca üç sayı var.
    { secure: serverEnv().cookieSecure, sameSite: 'lax', path: '/', maxAge: MERGE_NOTICE_SECONDS },
  );
}
