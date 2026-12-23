const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;
const weekdays = new Map<string, Intl.DateTimeFormat>();

function weekday(date: Date, timeZone: string): string {
  let format = weekdays.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { timeZone, weekday: 'short' });
    weekdays.set(timeZone, format);
  }
  return format.format(date);
}

/**
 * `start`a market saatine göre `days` iş günü ekler. Cumartesi, pazar ve market ayarındaki resmî
 * tatiller (`holidays`, yerel `YYYY-MM-DD`) sayılmaz. Saat korunur.
 */
export function addBusinessDays(
  start: Date,
  days: number,
  timeZone: string,
  holidays: readonly string[] = [],
): Date {
  const closed = new Set(holidays);
  let date = start;
  let added = 0;
  while (added < days) {
    date = new Date(date.getTime() + DAY_MS);
    const day = weekday(date, timeZone);
    if (day !== 'Sat' && day !== 'Sun' && !closed.has(localDate(date, timeZone))) added++;
  }
  return date;
}

export const addHours = (date: Date, hours: number) => new Date(date.getTime() + hours * HOUR_MS);
export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);
export const addMinutes = (date: Date, minutes: number) =>
  new Date(date.getTime() + minutes * 60_000);

/** Saat dilimindeki ofset (ms): yerel saat − UTC. */
function zoneOffset(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const local = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return local - Math.floor(date.getTime() / 1000) * 1000;
}

/** Saat dilimine göre günün yerel tarihi (`YYYY-MM-DD`). */
export function localDate(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(date);
}

/** `date` anının bulunduğu yerel günün başlangıcı (UTC anı). Yaz saati geçişinde doğru. */
export function startOfLocalDay(date: Date, timeZone: string): Date {
  const [y, m, d] = localDate(date, timeZone).split('-').map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d);
  const first = guess - zoneOffset(new Date(guess), timeZone);
  return new Date(guess - zoneOffset(new Date(first), timeZone));
}
