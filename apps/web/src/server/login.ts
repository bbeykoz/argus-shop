import type { InternalPath } from '@argus/config';
import type { Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { safeNext, type TokenPair } from '@argus/bff';
import { getPathname } from '../i18n/navigation';
import { setSession } from './api';
import { mergeGuestCart } from './guest-cart';
import { setMfaChallenge } from './session';

export type LoginResponse =
  | (TokenPair & { readonly user: { readonly id: string } })
  | { readonly mfaRequired: true; readonly mfaToken: string; readonly expiresIn: number };

export async function localePath(
  href: Exclude<InternalPath, `${string}[${string}`>,
): Promise<string> {
  return getPathname({ href, locale: (await getLocale()) as Locale });
}

/**
 * İlk adımı geçen kullanıcı: ikinci adım isteniyorsa kod formuna, değilse oturum açılıp gitmek
 * istediği sayfaya. Şifreyle ve Google / Apple ile giriş aynı yoldan geçer.
 */
export async function finishLogin(data: LoginResponse, rawNext: unknown): Promise<never> {
  if ('mfaRequired' in data) {
    await setMfaChallenge(data.mfaToken, data.expiresIn);
    // İkinci adım aynı sayfada; `next` korunur.
    const next = safeNext(rawNext, '');
    redirect(
      `${await localePath('/login')}?step=mfa${next ? `&next=${encodeURIComponent(next)}` : ''}`,
    );
  }
  await setSession(data);
  await mergeGuestCart();
  redirect(safeNext(rawNext, await localePath('/account')));
}
