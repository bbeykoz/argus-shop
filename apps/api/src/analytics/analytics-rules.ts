import type { AnalyticsConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { addDays } from '../finance/finance-dashboard.service.js';
import { localDate, startOfLocalDay } from '../orders/deadlines.js';

/** Aylık tekil aktif kullanıcı penceresi (gün, o gün dahil). */
export const MONTH_DAYS = 30;
/** Günlük aktif kullanıcı anahtarı: aylık sayım için pencereden biraz uzun yaşar. */
export const ACTIVE_TTL_SECONDS = (MONTH_DAYS + 10) * 86_400;
/** Görüntüleme sayacı: saatlik özet dünü de yazar; iki günden sonrası gerekmez. */
export const VIEWS_TTL_SECONDS = 3 * 86_400;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface DayRange {
  readonly from: string;
  readonly to: string;
}

/**
 * Redis anahtarları (ADR-0063). Aktif kullanıcı HyperLogLog'dur: yalnızca yaklaşık tekil sayı
 * tutar, eklenen kimlik geri okunamaz. Görüntüleme, kategoriye göre sayaçtır.
 */
export const activeKey = (market: Market, day: string) =>
  `analytics:${market.toLowerCase()}:active:${day}`;
export const viewsKey = (market: Market, day: string) =>
  `analytics:${market.toLowerCase()}:views:${day}`;
/** Aynı günün ilan başına sayacı (satıcının özeti, ADR-0125). */
export const listingViewsKey = (market: Market, day: string) =>
  `analytics:${market.toLowerCase()}:listing-views:${day}`;

/**
 * İlan başına görüntülemenin saklandığı gün sayısı: özetin en uzun dönemi ve karşılaştırdığı
 * önceki dönem.
 */
export const listingViewRetention = (config: Pick<AnalyticsConfig, 'maxRangeDays'>): number =>
  config.maxRangeDays * 2;

/** Günün ve önceki 29 günün anahtarları (aylık tekil aktif kullanıcı). */
export const monthKeys = (market: Market, day: string): string[] =>
  Array.from({ length: MONTH_DAYS }, (_, i) => activeKey(market, addDays(day, -i)));

const isDay = (value: unknown): value is string =>
  typeof value === 'string' && DAY.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));

/**
 * Dönem: varsayılan son `defaultRangeDays` gün (bugün dahil, marketin yerel günü). Ters aralık
 * çevrilir, gelecek gün bugüne çekilir, `maxRangeDays`'ten uzun aralık kısaltılır.
 */
export function resolveRange(
  input: { readonly from?: unknown; readonly to?: unknown },
  config: Pick<AnalyticsConfig, 'defaultRangeDays' | 'maxRangeDays'>,
  timeZone: string,
  now = new Date(),
): DayRange {
  const today = localDate(now, timeZone);
  let to = isDay(input.to) && input.to < today ? input.to : today;
  let from = isDay(input.from) ? input.from : addDays(to, -(config.defaultRangeDays - 1));
  if (from > to) [from, to] = [to, from];
  if (from < addDays(to, -(config.maxRangeDays - 1)))
    from = addDays(to, -(config.maxRangeDays - 1));
  return { from, to };
}

/** Dönemin gün sayısı (iki uç dahil). */
export const rangeLength = (range: DayRange): number =>
  Math.round(
    (Date.parse(`${range.to}T12:00:00Z`) - Date.parse(`${range.from}T12:00:00Z`)) / 86_400_000,
  ) + 1;

/** Hemen önceki eşit uzunlukta dönem (karşılaştırma için). */
export function previousRange(range: DayRange): DayRange {
  const length = rangeLength(range);
  return { from: addDays(range.from, -length), to: addDays(range.from, -1) };
}

/** Dönemin günleri, sırayla. */
export const daysOf = (range: DayRange): string[] =>
  Array.from({ length: rangeLength(range) }, (_, i) => addDays(range.from, i));

/** Yerel günün başlangıcı (UTC anı). Öğlen UTC, TR ve BG'de aynı yerel güne düşer. */
export const dayStart = (day: string, timeZone: string): Date =>
  startOfLocalDay(new Date(`${day}T12:00:00Z`), timeZone);

/** Oran, baz puan olarak (1 = %0,01). Payda sıfırsa `null` (oran tanımsız). */
export function rateBp(part: number, whole: number): number | null {
  if (whole <= 0) return null;
  return Math.round((part / whole) * 10_000);
}

/** Önceki döneme göre değişim, baz puan. Önceki sıfırsa `null` (yüzde tanımsız). */
export function changeBp(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 10_000);
}

/**
 * Materyalize yoldan (`/<kök>/<…>/<id>/`) verilen derinlikteki atanın kimliği: kategori kırılımı
 * seçilen kategorinin çocuklarına göre toplanır. Yol o derinliğe inmiyorsa `null`.
 */
export function ancestorAt(path: string, depth: number): string | null {
  return path.split('/').filter(Boolean)[depth] ?? null;
}
