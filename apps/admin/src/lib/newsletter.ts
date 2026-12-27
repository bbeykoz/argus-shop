import { LOCALES, type Locale } from '@argus/types';

export type NewsletterStatus = 'SENDING' | 'SENT' | 'SKIPPED';

export interface NewsletterOverview {
  readonly enabled: boolean;
  readonly weekday: number;
  readonly hour: number;
  readonly minItems: number;
  readonly recipients: number;
  readonly issues: readonly {
    readonly week: string;
    readonly status: NewsletterStatus;
    readonly items: number;
    readonly sent: number;
    readonly startedAt: string;
    readonly finishedAt: string | null;
  }[];
}

export interface NewsletterPreview {
  readonly subject: string;
  readonly html: string;
  readonly items: number;
}

/** Önizleme dili: adresteki geçerliyse o, değilse marketin varsayılanı. */
export function previewLocale(
  value: string | string[] | undefined,
  supported: readonly Locale[],
  fallback: Locale,
): Locale {
  const locale = LOCALES.find((candidate) => candidate === value);
  return locale && supported.includes(locale) ? locale : fallback;
}

/** `2026-W52` → yıl ve hafta. */
export function weekParts(week: string): { readonly year: string; readonly week: number } {
  const [year = '', number = ''] = week.split('-W');
  return { year, week: Number(number) };
}

/** ISO hafta gününü (1 = Pazartesi) taşıyan bir tarih; gün adını biçimlendirmek için. */
export const weekdayDate = (weekday: number): Date => new Date(Date.UTC(2024, 0, weekday));
