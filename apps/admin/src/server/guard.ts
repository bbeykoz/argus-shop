import type { Locale, Market } from '@argus/types';
import { notFound } from 'next/navigation';
import { getLocale } from 'next-intl/server';
import { getPathname, redirect } from '../i18n/navigation';
import {
  canManage,
  hasRole,
  isStaff,
  marketFromSegment,
  type Staff,
  type StaffRole,
} from '../lib/staff';
import { signedInUser } from './session';

/**
 * Sayfa kapısı. Arayüz yalnızca menüyü ve sayfayı gizler; asıl yetki denetimi her API
 * isteğinde StaffGuard'dadır (rol, 2FA ve market veritabanından okunur, ADR-0010).
 */
export async function requireSignedIn(): Promise<Staff> {
  const staff = await signedInUser();
  if (staff) return staff;
  const locale = (await getLocale()) as Locale;
  return redirect({ href: '/login', locale });
}

export type StaffAccess =
  | { readonly ok: true; readonly staff: Staff; readonly market: Market }
  | { readonly ok: false; readonly staff: Staff };

/**
 * Market sayfası: oturum yoksa giriş sayfasına gönderir; geçersiz market parçası 404'tür.
 * Rol veya market yetkisi yoksa `ok: false` döner (sayfa "erişim yok" gösterir).
 */
export async function staffAccess(
  segment: string,
  role?: StaffRole | readonly StaffRole[],
): Promise<StaffAccess> {
  const market = marketFromSegment(segment);
  if (!market) notFound();
  const staff = await requireSignedIn();
  const ok = isStaff(staff) && canManage(staff, market) && (!role || hasRole(staff, role));
  return ok ? { ok, staff, market } : { ok, staff };
}

export async function loginPath(): Promise<string> {
  return getPathname({ href: '/login', locale: (await getLocale()) as Locale });
}
