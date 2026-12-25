import { serializeGuestCart, type GuestLine } from '@argus/types';

/**
 * Girişsiz sepet (giydirme d5, ADR-0103): yalnızca ilan kimliği ve adet, ziyaretçinin çerezinde.
 * Satır kuralları `@argus/types` içindedir. Kişisel veri taşımaz, sunucuda saklanmaz; girişte
 * hesabın sepetine katılır ve silinir.
 */

const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export const guestCartCookieName = (secure: boolean): string =>
  secure ? '__Host-argus_cart' : 'argus_cart';

export function guestCartCookie(lines: readonly GuestLine[], secure: boolean) {
  return {
    name: guestCartCookieName(secure),
    value: serializeGuestCart(lines),
    options: {
      httpOnly: true,
      secure,
      sameSite: 'lax' as const,
      path: '/',
      maxAge: lines.length > 0 ? MAX_AGE_SECONDS : 0,
    },
  };
}

/** Girişten sonraki "sepetiniz sizi bekliyordu" bilgisi: iki sayı, bir dakika; gösterince silinir. */
export const MERGE_NOTICE_COOKIE = 'argus_cart_merged';
export const MERGE_NOTICE_SECONDS = 60;

export const mergeNotice = (merged: number, skipped: number): string => `${merged}.${skipped}`;

export function parseMergeNotice(
  value: string | undefined,
): { readonly merged: number; readonly skipped: number } | null {
  const match = /^(\d{1,2})\.(\d{1,2})$/.exec(value ?? '');
  if (!match) return null;
  const [merged, skipped] = [Number(match[1]), Number(match[2])];
  return merged + skipped > 0 ? { merged, skipped } : null;
}
