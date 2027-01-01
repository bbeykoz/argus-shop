import type { MarketConfig } from './schema.js';

/**
 * Ev gezme randevusunun saat ızgarası (ADR-0149). Saatler marketin saat dilimindedir; satıcının
 * ekranı ve sunucu aynı ızgarayı kullanır.
 */
export type ViewingsConfig = MarketConfig['viewings'];
type Grid = Pick<ViewingsConfig, 'firstHour' | 'lastHour' | 'slotMinutes'>;

const DAY_MS = 86_400_000;
const pad = (value: number) => String(value).padStart(2, '0');

/** Günün açılabilen saatleri: `09:00`, `09:30`… Son randevu `lastHour`da biter. */
export function viewingHours({ firstHour, lastHour, slotMinutes }: Grid): string[] {
  const hours: string[] = [];
  for (let at = firstHour * 60; at + slotMinutes <= lastHour * 60; at += slotMinutes) {
    hours.push(`${pad(Math.floor(at / 60))}:${pad(at % 60)}`);
  }
  return hours;
}

const parts = new Map<string, Intl.DateTimeFormat>();

/** Anın yereldeki günü (`2027-01-05`) ve saati (`14:30`). */
export function localParts(date: Date, timeZone: string): { day: string; hour: string } {
  let format = parts.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    parts.set(timeZone, format);
  }
  const of = new Map(format.formatToParts(date).map(({ type, value }) => [type, value]));
  return {
    day: `${of.get('year')}-${of.get('month')}-${of.get('day')}`,
    hour: `${of.get('hour')}:${of.get('minute')}`,
  };
}

/** Yerel gün ve saatin anı; yaz saatine geçişte atlanan saat null döner. */
export function zonedTime(day: string, hour: string, timeZone: string): Date | null {
  const wanted = Date.parse(`${day}T${hour}:00.000Z`);
  if (Number.isNaN(wanted)) return null;
  let at = wanted;
  // İkinci tur, tahminin ofseti geçiş gününde farklı çıktığında düzeltir.
  for (let round = 0; round < 2; round += 1) {
    const local = localParts(new Date(at), timeZone);
    at += wanted - Date.parse(`${local.day}T${local.hour}:00.000Z`);
  }
  const result = new Date(at);
  const local = localParts(result, timeZone);
  return local.day === day && local.hour === hour ? result : null;
}

/** Bugünden başlayan yerel günler. */
export function viewingDays(now: Date, timeZone: string, count: number): string[] {
  const first = Date.parse(`${localParts(now, timeZone).day}T00:00:00.000Z`);
  return Array.from({ length: count }, (_, index) =>
    new Date(first + index * DAY_MS).toISOString().slice(0, 10),
  );
}

/** Randevuya açılabilecek an mı: ızgarada, süre içinde ve en az `noticeHours` sonra. */
export function isViewingTime(
  at: Date,
  config: ViewingsConfig,
  timeZone: string,
  now: Date,
): boolean {
  if (at.getTime() < now.getTime() + config.noticeHours * 3_600_000) return false;
  if (at.getUTCSeconds() !== 0 || at.getUTCMilliseconds() !== 0) return false;
  const { day, hour } = localParts(at, timeZone);
  return (
    viewingHours(config).includes(hour) &&
    viewingDays(now, timeZone, config.daysAhead).includes(day)
  );
}
