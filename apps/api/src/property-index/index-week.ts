import { localDate } from '../orders/deadlines.js';

const DAY_MS = 86_400_000;
export const WEEK_MS = 7 * DAY_MS;

/** Marketin saat diliminde haftanın pazartesi günü, UTC gece yarısı olarak (tarih sütunu). */
export function weekStart(now: Date, timeZone: string): Date {
  const date = new Date(`${localDate(now, timeZone)}T00:00:00.000Z`);
  // Pazar 0'dır; hafta pazartesi başlar.
  return new Date(date.getTime() - ((date.getUTCDay() + 6) % 7) * DAY_MS);
}

export const isoDay = (date: Date): string => date.toISOString().slice(0, 10);

export interface WeekPoint {
  readonly week: Date;
  readonly medianMinor: number;
}

/** Değişimin ölçüldüğü süre ve kaydın bu süreden en çok sapması (hafta). */
export const CHANGE_WEEKS = 12;
const CHANGE_SLACK = 2;

/**
 * Bugünkü ortancanın yaklaşık üç ay öncekinden farkı (baz puan). O günlerde kayıt yoksa null:
 * daha kısa bir süre "üç aylık değişim" diye gösterilmez.
 */
export function changeSince(
  points: readonly WeekPoint[],
  medianMinor: number | null | undefined,
  week: Date,
): number | null {
  if (!medianMinor) return null;
  const target = week.getTime() - CHANGE_WEEKS * WEEK_MS;
  const distance = (point: WeekPoint) => Math.abs(point.week.getTime() - target);
  const past = points
    .filter((point) => distance(point) <= CHANGE_SLACK * WEEK_MS && point.medianMinor > 0)
    .sort((a, b) => distance(a) - distance(b))[0];
  if (!past) return null;
  return Math.round(((medianMinor - past.medianMinor) / past.medianMinor) * 10_000);
}

/** Satılık fiyatın kaç yıllık kiraya denk geldiği (bir ondalık); biri bilinmiyorsa null. */
export function yearsToPay(
  saleMinor: number | null | undefined,
  rentMinor: number | null | undefined,
): number | null {
  return saleMinor && rentMinor ? Math.round((saleMinor / (rentMinor * 12)) * 10) / 10 : null;
}
