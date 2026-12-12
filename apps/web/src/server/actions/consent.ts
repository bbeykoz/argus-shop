'use server';

import { cookies } from 'next/headers';
import { serverEnv } from '../../env';
import { consentCookie } from '../../lib/ads';
import { refreshPages } from '../form';

/**
 * Çerez tercihi (ADR-0059): zorunlu çerezler her zaman, reklam çerezleri yalnızca onayla.
 * Tercih tarayıcıda sürümlü çerezde tutulur; sayfalar yeniden çizilince reklam ağı yerleri
 * tercihe göre açılır veya kapanır.
 */
export async function saveConsentAction(ads: boolean): Promise<void> {
  const cookie = consentCookie({ ads: ads === true }, serverEnv().cookieSecure);
  (await cookies()).set(cookie.name, cookie.value, cookie.options);
  refreshPages();
}
