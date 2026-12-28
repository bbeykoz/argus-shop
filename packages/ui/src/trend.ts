import type { TrendPoint, TrendTick } from './trend-chart.js';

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

export interface TrendFormat {
  readonly day: (value: string) => string;
  /** Noktanın değeri (ipucu, uç etiketi). */
  readonly number: (value: number) => string;
  /** Eksen etiketi; verilmezse `number`. */
  readonly tick?: (value: number) => string;
  readonly noData: string;
}

/** Günlük seriyi grafiğe hazırlar: biçimli noktalar, yuvarlak üst sınır ve tam sayı çizgiler. */
export function trendOf<Row extends { readonly day: string }>(
  daily: readonly Row[],
  pick: (row: Row) => number | null,
  format: TrendFormat,
): { points: TrendPoint[]; max: number; ticks: TrendTick[] } {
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
    .map((tick) => ({ value: tick, label: (format.tick ?? format.number)(tick) }));
  return { points, max, ticks };
}
