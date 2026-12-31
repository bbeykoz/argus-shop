import type { GarageForm } from '@argus/config';
import { isoDay, WEEK_MS } from '../property-index/index-week.js';

const DAY_MS = 86_400_000;

/** İki takvim günü arasındaki fark; geçmişse eksi. */
export const daysBetween = (from: Date, to: Date): number =>
  Math.round((to.getTime() - from.getTime()) / DAY_MS);

/**
 * Şimdi gönderilecek hatırlatmanın günü (30, 7, 1): kalan günü kapsayan en küçük basamak. O basamak
 * ya da daha yakını gönderildiyse, vakti gelmediyse veya gün geçtiyse null.
 */
export function reminderDue(
  daysLeft: number,
  sentDays: number | null,
  remindDays: readonly number[],
): number | null {
  if (daysLeft < 0) return null;
  const step = Math.min(...remindDays.filter((days) => days >= daysLeft));
  return Number.isFinite(step) && (sentDays === null || step < sentDays) ? step : null;
}

/** Formda sorulan alanlar; gerisi (donanım, boya) garajda tutulmaz. */
export const pickFields = (
  form: GarageForm,
  values: Readonly<Record<string, unknown>>,
): Record<string, unknown> =>
  Object.fromEntries(form.fields.flatMap((key) => (key in values ? [[key, values[key]]] : [])));

/** Kilometre dışında bir alan değiştiyse eski değerler başka bir araca aittir: grafik baştan başlar. */
export const sameThing = (
  a: Readonly<Record<string, unknown>>,
  b: Readonly<Record<string, unknown>>,
): boolean =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].every(
    (key) => key === 'km' || a[key] === b[key],
  );

/** Aynı aracın bir yaş büyüğü: bugünkü ilanlarda bir yıl sonraki hâlinin karşılığı. */
export function yearLater(
  values: Readonly<Record<string, unknown>>,
  yearlyKm: number,
): Record<string, unknown> | null {
  const { year, km } = values;
  if (typeof year !== 'number') return null;
  return { ...values, year: year - 1, ...(typeof km === 'number' ? { km: km + yearlyKm } : {}) };
}

export interface WeekValue {
  readonly week: Date;
  readonly medianMinor: bigint | number;
}

export interface HistoryPoint {
  readonly week: string;
  readonly amountMinor: number | null;
}

/** Grafiğin haftaları: ilk kayıttan bugüne aralıksız, kaydı olmayan hafta boş; bu hafta güncel değer. */
export function weeklyHistory(
  values: readonly WeekValue[],
  week: Date,
  currentMinor: number | null,
): HistoryPoint[] {
  const byWeek = new Map(values.map((v) => [v.week.getTime(), Number(v.medianMinor)]));
  if (currentMinor !== null) byWeek.set(week.getTime(), currentMinor);
  if (byWeek.size === 0) return [];
  const first = Math.min(...byWeek.keys());
  const length = Math.floor((week.getTime() - first) / WEEK_MS) + 1;
  return Array.from({ length }, (_, i) => {
    const at = first + i * WEEK_MS;
    return { week: isoDay(new Date(at)), amountMinor: byWeek.get(at) ?? null };
  });
}

/** İlk kayıttan bugüne değişim (baz puan); tek hafta varsa null. */
export function changeSinceFirst(
  history: readonly HistoryPoint[],
): { readonly since: string; readonly basisPoints: number; readonly amountMinor: number } | null {
  const known = history.filter((point) => point.amountMinor !== null);
  const first = known[0];
  const last = known.at(-1);
  if (!first || !last || first === last || first.amountMinor === 0) return null;
  const amountMinor = last.amountMinor! - first.amountMinor!;
  return {
    since: first.week,
    amountMinor,
    basisPoints: Math.round((amountMinor / first.amountMinor!) * 10_000),
  };
}
