import type { InternalPath } from '@argus/config';
import type { Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { getPathname } from '../i18n/navigation';
import { currentUser, type Me } from './session';

/** Oturum yoksa giriş sayfasına gönderir; girişten sonra `returnTo` sayfasına dönülür. */
export async function requireUser(
  returnTo: Exclude<InternalPath, '/user/[id]'> = '/account',
): Promise<Me> {
  const me = await currentUser();
  if (me) return me;
  const locale = (await getLocale()) as Locale;
  const next = getPathname({ href: returnTo, locale });
  redirect(`${getPathname({ href: '/login', locale })}?next=${encodeURIComponent(next)}`);
}
