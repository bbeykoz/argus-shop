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
 * `start`a market saatine göre `days` iş günü ekler (cumartesi ve pazar sayılmaz). Saat korunur.
 * Resmî tatiller henüz sayılmıyor (teknik borç: market ayarında tatil takvimi).
 */
export function addBusinessDays(start: Date, days: number, timeZone: string): Date {
  let date = start;
  let added = 0;
  while (added < days) {
    date = new Date(date.getTime() + DAY_MS);
    const day = weekday(date, timeZone);
    if (day !== 'Sat' && day !== 'Sun') added++;
  }
  return date;
}

export const addHours = (date: Date, hours: number) => new Date(date.getTime() + hours * HOUR_MS);
export const addDays = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);
export const addMinutes = (date: Date, minutes: number) =>
  new Date(date.getTime() + minutes * 60_000);
