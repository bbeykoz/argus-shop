/**
 * CS2 skin aşınması (göze çarpanlar 10, ADR-0150). Oyun 0 ile 1 arası bir aşınma değeri (float)
 * verir; beş dış görünüm sınıfı bu değerin aralıklarıdır. Sınırlar oyunundur, markete bağlı değil.
 * `value` katalogdaki `skinExterior` seçeneğidir; kısaltma (`code`) her dilde aynı yazılır.
 */
export const SKIN_EXTERIOR = 'skinExterior';
export const SKIN_FLOAT = 'skinFloat';
/** Dış görünüm alanı yalnızca bu oyunda sorulur. */
export const SKIN_GAME = 'cs2';

export interface SkinExterior {
  readonly value: string;
  readonly code: string;
  readonly min: number;
  readonly max: number;
}

export const SKIN_EXTERIORS: readonly SkinExterior[] = [
  { value: 'cs2-fn', code: 'FN', min: 0, max: 0.07 },
  { value: 'cs2-mw', code: 'MW', min: 0.07, max: 0.15 },
  { value: 'cs2-ft', code: 'FT', min: 0.15, max: 0.38 },
  { value: 'cs2-ww', code: 'WW', min: 0.38, max: 0.45 },
  { value: 'cs2-bs', code: 'BS', min: 0.45, max: 1 },
];

export const skinExterior = (value: unknown): SkinExterior | null =>
  SKIN_EXTERIORS.find((exterior) => exterior.value === value) ?? null;

/** Yazılan aşınma değeri seçilen sınıfın aralığında mı (sınırdaki değer iki sınıfa da uyar). */
export function wearFits(exterior: unknown, wear: number): boolean {
  const range = skinExterior(exterior);
  return range !== null && wear >= range.min && wear <= range.max;
}
