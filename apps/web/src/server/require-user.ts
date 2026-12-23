import type { Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { getPathname } from '../i18n/navigation';
import { signedInUser, type Me } from './session';

type Href = Parameters<typeof getPathname>[0]['href'];

/**
 * Oturum yoksa giriş sayfasına gönderir; girişten sonra `returnTo` sayfasına dönülür. Oturum
 * bilgisi geçici olarak alınamazsa hata sayfası gösterilir (T3-2).
 */
export async function requireUser(returnTo: Href = '/account'): Promise<Me> {
  const me = await signedInUser();
  if (me) return me;
  const locale = (await getLocale()) as Locale;
  const next = getPathname({ href: returnTo, locale });
  redirect(`${getPathname({ href: '/login', locale })}?next=${encodeURIComponent(next)}`);
}
