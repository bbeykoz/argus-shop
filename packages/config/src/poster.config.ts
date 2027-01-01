/**
 * Camına as (ADR-0143): ilanın basılan afişi. Aracın camına, evin penceresine asılır; karekod ilanı
 * açar. Ülkeye göre değişmez.
 */
const POSTER_ROOTS: ReadonlySet<string> = new Set(['vehicles', 'realEstate']);

export type PosterKind = 'sale' | 'rent';

/** Afişin büyük yazısı; afişi olmayan kategoride null. `key` ilanın kategorisinin anahtarıdır. */
export function posterKind(key: string): PosterKind | null {
  if (!POSTER_ROOTS.has(key.split('.')[0]!)) return null;
  return /\.(rent|rental)$/.test(key) ? 'rent' : 'sale';
}

/** Afişteki kısa adres: `/i/<ilan numarası>`. Elle yazılabilsin diye dil ve başlık taşımaz. */
export const posterPath = (number: number): string => `/i/${number}`;
