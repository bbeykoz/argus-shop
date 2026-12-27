import type { PriceInsightConfig, PriceScopeId, PriceVerdict } from '@argus/config';
import type { MoneyView } from './listing-api';

/** `GET /v1/search/price-insight/:id` yanıtındaki gösterge (rakip 1, ADR-0118). */
export interface PriceInsightView {
  readonly verdict: PriceVerdict;
  readonly basis: 'TOTAL' | 'AREA';
  readonly value: MoneyView;
  readonly median: MoneyView;
  readonly low: MoneyView;
  readonly high: MoneyView;
  readonly differenceBasisPoints: number;
  readonly count: number;
  readonly scope: PriceScopeId;
  readonly place: string | null;
}

/** Ölçeğin eşit genişlikteki bölümleri, ucuzdan pahalıya. Şüpheli fiyat ilk bölümün başındadır. */
export const GAUGE_BANDS = ['great', 'good', 'fair', 'high'] as const;

type Thresholds = Pick<
  PriceInsightConfig,
  'suspiciousBelowBps' | 'greatBelowBps' | 'goodBelowBps' | 'highAboveBps'
>;

/**
 * İğnenin ölçekteki yeri (yüzde). Bölümler eşit genişliktedir; fark, düştüğü bölümün eşikleri
 * arasında oranlanır. Uçlarda iğne ölçeğin içinde kalır.
 */
export function gaugePosition(differenceBasisPoints: number, limits: Thresholds): number {
  const stops = [
    -limits.suspiciousBelowBps,
    -limits.greatBelowBps,
    -limits.goodBelowBps,
    limits.highAboveBps,
    limits.highAboveBps + limits.suspiciousBelowBps,
  ];
  const width = 100 / GAUGE_BANDS.length;
  const band = stops.findIndex(
    (from, i) => i < GAUGE_BANDS.length && differenceBasisPoints < stops[i + 1]!,
  );
  const at = band < 0 ? GAUGE_BANDS.length - 1 : band;
  const share = (differenceBasisPoints - stops[at]!) / (stops[at + 1]! - stops[at]!);
  return Math.min(98, Math.max(2, (at + share) * width));
}
