import type { NewsletterConfig } from '@argus/config';

const DAY_MS = 86_400_000;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Marketin yerel saatiyle an: ISO hafta günü (1 = Pazartesi), saat ve ISO haftası (`2026-W52`). */
export interface LocalMoment {
  readonly weekday: number;
  readonly hour: number;
  readonly week: string;
}

/** Takvim gününün ISO haftası: hafta, perşembesinin yılına aittir. */
function isoWeek(year: number, month: number, day: number): string {
  const date = new Date(Date.UTC(year, month - 1, day));
  const thursday = new Date(date.getTime() + (4 - (date.getUTCDay() || 7)) * DAY_MS);
  const start = Date.UTC(thursday.getUTCFullYear(), 0, 1);
  const week = Math.floor((thursday.getTime() - start) / (7 * DAY_MS)) + 1;
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}

export function localMoment(now: Date, timeZone: string): LocalMoment {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      hour: '2-digit',
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );
  return {
    weekday: WEEKDAYS.indexOf(parts.weekday!) + 1,
    hour: Number(parts.hour),
    week: isoWeek(Number(parts.year), Number(parts.month), Number(parts.day)),
  };
}

/** Gönderim günü ve saati geldi mi; saat kaçtıysa aynı gün içinde telafi edilir. */
export const isDue = (moment: LocalMoment, config: NewsletterConfig): boolean =>
  config.enabled && moment.weekday === config.weekday && moment.hour >= config.hour;
