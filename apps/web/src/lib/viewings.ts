import {
  isViewingTime,
  localParts,
  viewingDays,
  viewingHours,
  zonedTime,
  type ViewingsConfig,
} from '@argus/config';

/** Ev gezme randevusu (ADR-0149): API yanıtları, saatlerin günlere dağılımı ve takvim dosyası. */
export interface OpenViewings {
  readonly slotMinutes: number;
  readonly slots: readonly { readonly id: string; readonly startsAt: string }[];
}

export interface ViewingView {
  readonly id: string;
  readonly role: 'BUYER' | 'SELLER';
  readonly startsAt: string;
  readonly listing: {
    readonly id: string;
    readonly title: string;
    readonly cover: string | null;
  };
  readonly person: string;
  readonly note: string | null;
}

export interface MyViewings {
  readonly slotMinutes: number;
  readonly items: readonly ViewingView[];
}

export interface ViewingPlan {
  readonly listing: { readonly id: string; readonly title: string };
  readonly note: string | null;
  readonly slots: readonly { readonly startsAt: string; readonly booked: boolean }[];
}

/** Yerel günün yazıları: `Sal`, `5`, `Oca`. Gün metni (`2027-01-05`) saat diliminden bağımsızdır. */
export interface DayLabel {
  readonly key: string;
  readonly weekday: string;
  readonly number: string;
  readonly month: string;
  /** Ekran okuyucu ve başlık için tam yazı: "5 Ocak Salı". */
  readonly full: string;
}

export function dayLabel(key: string, locale: string): DayLabel {
  const date = new Date(`${key}T00:00:00.000Z`);
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(date);
  return {
    key,
    weekday: format({ weekday: 'short' }),
    number: String(date.getUTCDate()),
    month: format({ month: 'short' }),
    full: format({ weekday: 'long', day: 'numeric', month: 'long' }),
  };
}

export interface PickerDay extends DayLabel {
  readonly slots: readonly { readonly id: string; readonly hour: string }[];
}

/** Boş saatler yerel günlere ayrılır; boş günler listede yoktur. */
export function pickerDays(
  slots: OpenViewings['slots'],
  timeZone: string,
  locale: string,
): PickerDay[] {
  const days = new Map<string, { id: string; hour: string }[]>();
  for (const { id, startsAt } of slots) {
    const { day, hour } = localParts(new Date(startsAt), timeZone);
    days.set(day, [...(days.get(day) ?? []), { id, hour }]);
  }
  return [...days].map(([key, hours]) => ({ ...dayLabel(key, locale), slots: hours }));
}

export interface PlannerDay extends DayLabel {
  readonly weekend: boolean;
  readonly cells: readonly {
    readonly hour: string;
    /** Saatin anı; artık açılamayan saatte null. */
    readonly time: string | null;
    readonly booked: boolean;
  }[];
}

/** Satıcının ızgarası: her günün saatleri, açılamayanı ve alınmış olanı işaretli. */
export function plannerDays(
  config: ViewingsConfig,
  slots: ViewingPlan['slots'],
  timeZone: string,
  locale: string,
  now: Date,
): PlannerDay[] {
  const booked = new Set(slots.filter((slot) => slot.booked).map((slot) => slot.startsAt));
  const hours = viewingHours(config);
  return viewingDays(now, timeZone, config.daysAhead).map((key) => {
    const weekday = new Date(`${key}T00:00:00.000Z`).getUTCDay();
    return {
      ...dayLabel(key, locale),
      weekend: weekday === 0 || weekday === 6,
      cells: hours.map((hour) => {
        const at = zonedTime(key, hour, timeZone);
        const time = at?.toISOString() ?? null;
        return {
          hour,
          time: at && isViewingTime(at, config, timeZone, now) ? time : null,
          booked: time !== null && booked.has(time),
        };
      }),
    };
  });
}

export const DAY_PARTS = ['morning', 'afternoon', 'evening'] as const;
export type DayPart = (typeof DAY_PARTS)[number];

export const dayPart = (hour: string): DayPart =>
  hour < '12:00' ? 'morning' : hour < '17:00' ? 'afternoon' : 'evening';

export const PLANNER_PRESETS = ['evenings', 'weekend'] as const;
export type PlannerPreset = (typeof PLANNER_PRESETS)[number];

/** Hazır seçim: hafta içi 18.00–20.00 arası ya da hafta sonu 11.00–16.00 arası. */
export function presetTimes(preset: PlannerPreset, days: readonly PlannerDay[]): string[] {
  const weekend = preset === 'weekend';
  const { from, to } = weekend ? { from: '11:00', to: '16:00' } : { from: '18:00', to: '20:00' };
  return days
    .filter((day) => day.weekend === weekend)
    .flatMap((day) => day.cells)
    .filter((cell) => !cell.booked && cell.hour >= from && cell.hour < to)
    .flatMap((cell) => cell.time ?? []);
}

const escapeText = (text: string) =>
  text.replace(/[\\;,]/g, (sign) => `\\${sign}`).replace(/\r?\n/g, '\\n');
const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
/** Satır en çok 75 sekizli olabilir; 30 karakter her alfabede altında kalır. */
const fold = (line: string) => (line.match(/.{1,30}/gsu) ?? []).join('\r\n ');

/** Telefon ve bilgisayar takvimine eklenen dosya (RFC 5545), bir saat önce uyarısıyla. */
export function calendarFile(
  viewing: {
    readonly id: string;
    readonly startsAt: string;
    readonly note: string | null;
  },
  title: string,
  slotMinutes: number,
  now: Date,
): string {
  const start = new Date(viewing.startsAt);
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Argus//Viewings//TR',
    'BEGIN:VEVENT',
    `UID:viewing-${viewing.id}@argus`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(new Date(start.getTime() + slotMinutes * 60_000))}`,
    `SUMMARY:${escapeText(title)}`,
    ...(viewing.note ? [`LOCATION:${escapeText(viewing.note)}`] : []),
    'BEGIN:VALARM',
    'TRIGGER:-PT1H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeText(title)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n');
}

export const calendarHref = (file: string): string =>
  `data:text/calendar;charset=utf-8,${encodeURIComponent(file)}`;

/** İlanın kategorisinde randevu alınabilir mi. */
export const hasViewings = (
  config: Pick<ViewingsConfig, 'enabled' | 'categories'>,
  categoryKeys: readonly string[],
): boolean =>
  config.enabled &&
  categoryKeys.some((key) =>
    config.categories.some((root) => key === root || key.startsWith(`${root}.`)),
  );
