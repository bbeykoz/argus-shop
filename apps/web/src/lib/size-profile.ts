import { SIZE_GROUPS, type SizeGuide } from '@argus/config';

/**
 * Kişinin bedenleri (ADR-0150): yalnızca bu tarayıcının çerezinde durur, hesaba yazılmaz. Sunucu
 * çerezi yalnızca "bana olanlar" bağlantısını ve ürün sayfasındaki işareti çizmek için okur.
 */
export const SIZE_COOKIE = 'argus_sizes';
const YEAR = 365 * 24 * 60 * 60;

export type SizeGroup = SizeGuide['id'];
export type SizeProfile = Readonly<Partial<Record<SizeGroup, readonly string[]>>>;

/** `womenClothing:m.l|menShoes:43`. Tanınmayan grup ve beden atılır. */
export function parseSizes(value: string | undefined): SizeProfile {
  const chosen = new Map(
    (value ?? '').split('|').map((part) => {
      const [group = '', sizes = ''] = part.split(':');
      return [group, sizes.split('.')] as const;
    }),
  );
  return Object.fromEntries(
    SIZE_GROUPS.flatMap(({ guide }) => {
      const sizes = guide.rows.map((row) => row.size);
      const kept = sizes.filter((size) => chosen.get(guide.id)?.includes(size));
      return kept.length > 0 ? [[guide.id, kept]] : [];
    }),
  );
}

export function sizeCookie(profile: SizeProfile): string {
  const value = Object.entries(profile)
    .filter(([, sizes]) => sizes.length > 0)
    .map(([group, sizes]) => `${group}:${sizes.join('.')}`)
    .join('|');
  return `${SIZE_COOKIE}=${value}; Path=/; Max-Age=${value ? YEAR : 0}; SameSite=Lax`;
}

/** `document.cookie` içindeki değer. */
export const sizesInCookies = (cookies: string): SizeProfile =>
  parseSizes(
    cookies
      .split('; ')
      .find((part) => part.startsWith(`${SIZE_COOKIE}=`))
      ?.slice(SIZE_COOKIE.length + 1),
  );

/** Bedeni grubuna ekler; öbürleri kalır. */
export const withSize = (profile: SizeProfile, group: SizeGroup, size: string): SizeProfile => ({
  ...profile,
  [group]: [...new Set([...(profile[group] ?? []), size])],
});

/** Harfli beden büyük yazılır; numara olduğu gibi. */
export const sizeLabel = (size: string): string => size.toUpperCase();

/** Süzgeçte tam olarak kişinin bedenleri mi seçili. */
export const sameSizes = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((size) => b.includes(size));
