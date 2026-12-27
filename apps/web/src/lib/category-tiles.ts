/** Karonun altı sütunlu ızgarada kapladığı sütun: tam satır, yarım, geniş, tek. */
export type TileSpan = 6 | 3 | 2 | 1;

const COLUMNS = 6;
/** İlk iki kategori en büyük karolardır. */
const LEADS = 2;

/**
 * Kategori karolarının genişlikleri, sırayla (görsel 1): kaç kategori olursa olsun altı sütunlu
 * ızgaranın son satırı dolar, tek başına karo kalmaz. Markette kategori kapanınca da geçerlidir.
 */
export function tileSpans(count: number): TileSpan[] {
  if (count <= 0) return [];
  if (count === 1) return [COLUMNS];
  const rest = count - LEADS;
  const leads: TileSpan[] = [3, 3];
  if (rest === 0) return leads;
  if (rest === 1) return [...leads, COLUMNS];
  if (rest === 2) return [...leads, 3, 3];
  const wide = (COLUMNS - (rest % COLUMNS)) % COLUMNS;
  return [...leads, ...Array.from({ length: rest }, (_, i): TileSpan => (i < wide ? 2 : 1))];
}
