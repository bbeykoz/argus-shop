/** Hesap listelerinin arama ve süzgeçleri (ADR-0146); değerler API'dekilerle aynı. */
export const FAVORITE_SORTS = ['newest', 'priceAsc', 'priceDesc', 'drop'] as const;
export type FavoriteSort = (typeof FAVORITE_SORTS)[number];
export const FAVORITE_SHOWS = ['all', 'dropped', 'gone'] as const;
export type FavoriteShow = (typeof FAVORITE_SHOWS)[number];
export const ORDER_STATES = ['open', 'completed', 'cancelled'] as const;
export type OrderState = (typeof ORDER_STATES)[number];

/** Arama metninin üst sınırı. */
export const TEXT_MAX = 100;

/** Adresteki arama metni: kırpılır, boşsa yoktur. */
export const listQuery = (value: string | string[] | undefined): string | undefined =>
  (typeof value === 'string' ? value.trim().slice(0, TEXT_MAX) : '') || undefined;

/** Adresteki seçim; tanınmayan değer yok sayılır. */
export const oneOf = <Value extends string>(
  values: readonly Value[],
  value: unknown,
): Value | undefined => values.find((option) => option === value);

/** Dolu alanlarla adres sorgusu. */
export function queryOf(
  fields: Readonly<Record<string, string | undefined>>,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(fields).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
}
