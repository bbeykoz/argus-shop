import { digitalDeliveryOf } from '../digital/digital-codes.service.js';
import { localDate, startOfLocalDay } from '../orders/deadlines.js';

const DAY_MS = 86_400_000;

/** Satıcı şu anda tatilde mi (ADR-0136). Bitiş anı geçtiyse bakım işi beklenmez. */
export const isAway = (until: Date | null | undefined, now: Date): until is Date =>
  until !== null && until !== undefined && until > now;

/**
 * Tatilde de satılan ilan: kodu anında ve kendiliğinden teslim edilir, satıcının bir şey yapması
 * gerekmez.
 */
export const sellsWhileAway = (listingType: string, attributes: unknown): boolean =>
  digitalDeliveryOf(listingType, attributes) === 'INSTANT';

/** Seçilebilecek dönüş günleri: yarından `maxDays` gün sonrasına kadar (yerel günler). */
export function returnDays(
  now: Date,
  timeZone: string,
  maxDays: number,
): { readonly min: string; readonly max: string } {
  const noon = new Date(`${localDate(now, timeZone)}T12:00:00Z`).getTime();
  const day = (offset: number) => new Date(noon + offset * DAY_MS).toISOString().slice(0, 10);
  return { min: day(1), max: day(maxDays) };
}

/** Dönüş gününün yerel başlangıcı; gün takvimde yoksa ya da aralık dışındaysa null. */
export function returnAt(day: string, now: Date, timeZone: string, maxDays: number): Date | null {
  const noon = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(noon.getTime()) || noon.toISOString().slice(0, 10) !== day) return null;
  const { min, max } = returnDays(now, timeZone, maxDays);
  return day < min || day > max ? null : startOfLocalDay(noon, timeZone);
}
