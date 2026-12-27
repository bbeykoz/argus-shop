import type { MoneyView } from './moderation';

/** Analitik panosu (API `AnalyticsService`, ADR-0063). */
export const ANALYTICS_METRICS = [
  'activeUsersAvg',
  'newUsers',
  'listings',
  'views',
  'conversations',
  'orders',
  'gmvMinor',
] as const;
export type AnalyticsMetric = (typeof ANALYTICS_METRICS)[number];

/** Kategoriye bağlı ölçüler (kırılım tablosunun sütunları). */
export const CATEGORY_METRICS = [
  'listings',
  'views',
  'conversations',
  'orders',
  'gmvMinor',
] as const;
export type CategoryMetric = (typeof CATEGORY_METRICS)[number];

/** Dönem kısayolları (gün). */
export const PRESETS = [7, 30, 90] as const;

type Counts = Readonly<Record<CategoryMetric, number>>;

export interface AnalyticsDay extends Counts {
  readonly day: string;
  readonly activeUsers: number | null;
  readonly newUsers: number;
}

export interface AnalyticsTotals extends Counts {
  readonly activeUsersAvg: number | null;
  readonly activeUsersPeak: number | null;
  readonly newUsers: number;
}

export interface AnalyticsCategory extends Counts {
  readonly id: string;
  readonly name: string;
  readonly hasChildren: boolean;
}

interface Range {
  readonly from: string;
  readonly to: string;
}

export type AnalyticsOverview =
  | { readonly enabled: false }
  | {
      readonly enabled: true;
      readonly currency: MoneyView['currency'];
      readonly timeZone: string;
      readonly range: Range;
      readonly previous: Range;
      readonly category: { readonly id: string; readonly name: string } | null;
      readonly path: readonly { readonly id: string; readonly name: string }[];
      readonly totals: AnalyticsTotals;
      readonly previousTotals: AnalyticsTotals;
      readonly change: Readonly<Record<AnalyticsMetric, number | null>>;
      readonly monthlyUsers: number | null;
      readonly funnel: {
        readonly views: number;
        readonly conversations: number;
        readonly orders: number;
        readonly viewToConversationBp: number | null;
        readonly conversationToOrderBp: number | null;
        readonly viewToOrderBp: number | null;
      };
      readonly daily: readonly AnalyticsDay[];
      readonly categories: readonly AnalyticsCategory[];
    };

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type Params = Readonly<Record<string, string | string[] | undefined>>;

/** API sorgusu: geçerli `from`, `to` ve kategori kimliği; diğerleri atılır. */
export function analyticsQuery(params: Params): string {
  const query = new URLSearchParams();
  for (const key of ['from', 'to'] as const) {
    const value = params[key];
    if (typeof value === 'string' && ISO_DAY.test(value)) query.set(key, value);
  }
  const category = params.category;
  if (typeof category === 'string' && UUID.test(category)) query.set('category', category);
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** Takvim günü ekler (`yyyy-aa-gg`; öğlen UTC üzerinden, saat dilimi yok). */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Kısayol dönemi: bitiş panonun dönem sonu, başlangıç `days - 1` gün önce. */
export function presetRange(to: string, days: number): Range {
  return { from: addDays(to, -(days - 1)), to };
}

/** Sayfa adresi: dönem ve kategori korunur (kategori `null` = tüm kategoriler). */
export function analyticsHref(
  base: string,
  range: Range,
  category: string | null | undefined,
): string {
  const query = new URLSearchParams({ from: range.from, to: range.to });
  if (category) query.set('category', category);
  return `${base}?${query.toString()}`;
}

/** Değişim: baz puandan ICU yüzde oranına ve yöne. Önceki dönem sıfırsa `null`. */
export function changeOf(basisPoints: number | null) {
  if (basisPoints === null) return null;
  const direction = basisPoints > 0 ? 'up' : basisPoints < 0 ? 'down' : 'flat';
  return { direction, rate: Math.abs(basisPoints) / 10_000 } as const;
}

/**
 * Eksen üst sınırı: en büyük değeri kapsayan yuvarlak sayı (1, 2, 5 × 10ⁿ); sıfırsa 1.
 * Çizgiler bu ölçeğe göre çizilir, ara çizgi yarısıdır.
 */
export function niceMax(max: number): number {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 5, 10]) if (step * power >= max) return step * power;
  return 10 * power;
}

/** Huni çubuğu genişliği (%): ilk aşama %100; sıfırdan büyük değer en az %1 görünür. */
export function funnelWidths(values: readonly number[]): number[] {
  const first = values[0] ?? 0;
  if (first <= 0) return values.map(() => 0);
  return values.map((v) => (v <= 0 ? 0 : Math.max(1, Math.min(100, (v / first) * 100))));
}

/** Kırılımdaki GMV çubuğu (%): en büyük satır %100. */
export function shareWidths(values: readonly number[]): number[] {
  const max = Math.max(0, ...values);
  if (max === 0) return values.map(() => 0);
  return values.map((v) => (v <= 0 ? 0 : Math.max(1, (v / max) * 100)));
}

export interface TrendFormat {
  readonly day: (value: string) => string;
  readonly number: (value: number) => string;
  readonly noData: string;
}

/** Günlük seriyi grafiğe hazırlar: biçimli noktalar, yuvarlak üst sınır ve tam sayı çizgiler. */
export function trendOf(
  daily: readonly AnalyticsDay[],
  pick: (row: AnalyticsDay) => number | null,
  format: TrendFormat,
) {
  const points = daily.map((row) => {
    const value = pick(row);
    return {
      day: row.day,
      label: format.day(row.day),
      value,
      text: value === null ? format.noData : format.number(value),
    };
  });
  const max = niceMax(Math.max(0, ...points.map((p) => p.value ?? 0)));
  const ticks = [0, max / 2, max]
    .filter((tick) => Number.isInteger(tick))
    .map((tick) => ({ value: tick, label: format.number(tick) }));
  return { points, max, ticks };
}
