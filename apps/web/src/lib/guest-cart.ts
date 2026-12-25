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

/** Girişten sonraki "sepetiniz sizi bekliyordu" bilgisi: üç sayı, bir dakika; gösterince silinir. */
export const MERGE_NOTICE_COOKIE = 'argus_cart_merged';
export const MERGE_NOTICE_SECONDS = 60;

export interface MergeNotice {
  readonly merged: number;
  /** Artık alınamayan ürünler. */
  readonly skipped: number;
  /** Hesabın sepeti dolduğu için çerezde kalan, hâlâ satıştaki ürünler. */
  readonly full: number;
}

export const mergeNotice = (merged: number, skipped: number, full: number): string =>
  `${merged}.${skipped}.${full}`;

export function parseMergeNotice(value: string | undefined): MergeNotice | null {
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{1,2})$/.exec(value ?? '');
  if (!match) return null;
  const [merged, skipped, full] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return merged + skipped + full > 0 ? { merged, skipped, full } : null;
}
