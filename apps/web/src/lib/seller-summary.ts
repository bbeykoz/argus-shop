import type { ListingStatus } from '@argus/types';
import type { MoneyView } from './listing-api';

/** Satış özeti (API `SellerSummaryService`, ADR-0125). */
export const SELLER_METRICS = [
  'views',
  'favorites',
  'conversations',
  'orders',
  'netMinor',
] as const;
export type SellerMetric = (typeof SELLER_METRICS)[number];
type Counts = Readonly<Record<SellerMetric, number>>;

/** Dönem kısayolları (gün); API yalnızca bunları kabul eder. */
export const SUMMARY_DAYS = [7, 30, 90] as const;

export interface SellerDay extends Counts {
  readonly day: string;
}

export interface SellerListing extends Counts {
  readonly id: string;
  readonly title: string;
  readonly status: ListingStatus;
  readonly price: MoneyView | null;
  readonly cover: string | null;
  readonly tip: 'PHOTOS' | 'PRICE' | 'PROMOTE' | null;
}

export type SellerSummary =
  | { readonly enabled: false }
  | {
      readonly enabled: true;
      readonly days: number;
      readonly currency: MoneyView['currency'];
      readonly range: { readonly from: string; readonly to: string };
      readonly totals: Counts;
      readonly change: Readonly<Record<SellerMetric, number | null>>;
      readonly daily: readonly SellerDay[];
      readonly listings: readonly SellerListing[];
    };

/** Adres çubuğundaki dönem; geçersizse boş (API varsayılanı kullanır). */
export function summaryQuery(days: unknown): string {
  const value = Number(days);
  return (SUMMARY_DAYS as readonly number[]).includes(value) ? `?days=${value}` : '';
}

/** Değişim: baz puandan yöne ve yüzde oranına. Önceki dönem sıfırsa `null`. */
export function changeOf(basisPoints: number | null) {
  if (basisPoints === null) return null;
  const direction = basisPoints > 0 ? 'up' : basisPoints < 0 ? 'down' : 'flat';
  return { direction, rate: Math.abs(basisPoints) / 10_000 } as const;
}

/** Bu orandan büyük artışta yüzde bir şey söylemez ("%631.920 arttı"): önceki sayı yazılır. */
const RATE_MAX = 10;

/** Büyük artışta önceki dönemin sayısı; yüzde anlamlıysa `null`. */
export function previousOf(total: number, basisPoints: number | null): number | null {
  if (basisPoints === null || basisPoints / 10_000 < RATE_MAX) return null;
  return Math.round(total / (1 + basisPoints / 10_000));
}

/** Önerinin götürdüğü yer: sihirbazın adımı ya da öne çıkarma sayfası. */
export function tipHref(id: string, tip: NonNullable<SellerListing['tip']>) {
  if (tip === 'PROMOTE')
    return { pathname: '/account/listings/[id]/promote', params: { id } } as const;
  return {
    pathname: '/post-listing/[id]',
    params: { id },
    query: { step: tip === 'PHOTOS' ? 'photos' : 'price' },
  } as const;
}

/** Dönemde hiçbir hareket yok mu: grafik yerine açıklama gösterilir. */
export function isQuiet(totals: Counts): boolean {
  return SELLER_METRICS.every((metric) => totals[metric] === 0);
}
