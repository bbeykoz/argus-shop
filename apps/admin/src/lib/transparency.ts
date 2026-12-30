import type { DsaNoticeReason, PenaltyLevel, PenaltyReason } from './penalties';

/** Şeffaflık raporu (API `TransparencyService`, DSA md. 15 ve 24; ADR-0065). */
export interface Outcome {
  readonly total: number;
  readonly actioned: number;
  readonly dismissed: number;
  readonly open: number;
}

export interface NoticeOutcome {
  readonly total: number;
  readonly removed: number;
  readonly noAction: number;
  readonly open: number;
}

export interface FlagOutcome {
  readonly total: number;
  readonly confirmed: number;
  readonly cleared: number;
  readonly open: number;
}

export const REPORT_KINDS = [
  'listings',
  'messages',
  'reviews',
  'questions',
  'buyRequests',
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export interface TransparencyReport {
  readonly from: string;
  readonly to: string;
  readonly activeRecipients: { readonly averageMonthly: number | null; readonly days: number };
  readonly notices: {
    readonly total: number;
    readonly byReason: Readonly<Record<DsaNoticeReason, NoticeOutcome>>;
    readonly medianHours: number | null;
    readonly withPenalty: number;
  };
  readonly userReports: Readonly<Record<ReportKind, Readonly<Record<string, Outcome>>>>;
  readonly ownInitiative: {
    readonly listingRejections: Readonly<Record<string, number>>;
    readonly automatedFlags: Readonly<Record<string, FlagOutcome>>;
    readonly reviewsHeld: number;
    readonly reviewsHidden: number;
    readonly questionsHidden: number;
    readonly buyRequestsHidden: number;
  };
  readonly penalties: {
    readonly total: number;
    readonly byLevel: Readonly<
      Record<PenaltyLevel, { readonly moderator: number; readonly automated: number }>
    >;
    readonly byReason: Readonly<Record<PenaltyReason, number>>;
    readonly revoked: number;
  };
  readonly appeals: {
    readonly total: number;
    readonly upheld: number;
    readonly revoked: number;
    readonly pending: number;
    readonly medianHours: number | null;
  };
}

export interface TransparencyExport {
  readonly fileName: string;
  readonly contentType: string;
  /** base64 */
  readonly data: string;
}

export interface Range {
  readonly from: string;
  readonly to: string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (value: unknown): value is string =>
  typeof value === 'string' && ISO_DAY.test(value) && !Number.isNaN(Date.parse(value));

type Params = Readonly<Record<string, string | string[] | undefined>>;

/** API sorgusu: yalnızca geçerli `from` ve `to`. */
export function transparencyQuery(params: Params): string {
  const query = new URLSearchParams();
  for (const key of ['from', 'to'] as const) {
    const value = params[key];
    if (isDay(value)) query.set(key, value);
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** Marketin yerel takvim günü (`yyyy-aa-gg`). */
export function localDay(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(now);
}

/** Dönem kısayolları: DSA raporu yarıyıllık ve yıllık verilir. */
export const PRESETS = ['thisHalf', 'lastHalf', 'thisYear', 'lastYear'] as const;
export type Preset = (typeof PRESETS)[number];

export function presetRange(preset: Preset, today: string): Range {
  const year = Number(today.slice(0, 4));
  const firstHalf = Number(today.slice(5, 7)) <= 6;
  switch (preset) {
    case 'thisHalf':
      return { from: `${year}-${firstHalf ? '01' : '07'}-01`, to: today };
    case 'lastHalf':
      return firstHalf
        ? { from: `${year - 1}-07-01`, to: `${year - 1}-12-31` }
        : { from: `${year}-01-01`, to: `${year}-06-30` };
    case 'thisYear':
      return { from: `${year}-01-01`, to: today };
    case 'lastYear':
      return { from: `${year - 1}-01-01`, to: `${year - 1}-12-31` };
  }
}

export function transparencyHref(base: string, range: Range): string {
  return `${base}?${new URLSearchParams({ from: range.from, to: range.to }).toString()}`;
}

export const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);
