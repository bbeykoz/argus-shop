import type { MarketConfig } from '@argus/config';

export type FavoriteOfferRules = MarketConfig['messaging']['favoriteOffer'];

const FULL = 10_000n;

/**
 * İndirimin ölçüldüğü fiyat: güncel fiyat ile son günlerin fiyatlarının en düşüğü. Fiyatı önce
 * yükseltip sonra "özel fiyat" vermek indirim sayılmaz.
 */
export function referencePrice(
  current: bigint,
  changes: readonly { readonly oldPriceMinor: bigint; readonly newPriceMinor: bigint }[],
): bigint {
  return changes.reduce((lowest, change) => {
    const price =
      change.oldPriceMinor < change.newPriceMinor ? change.oldPriceMinor : change.newPriceMinor;
    return price > 0n && price < lowest ? price : lowest;
  }, current);
}

/** Verilebilecek en düşük ve en yüksek özel fiyat; aralık yoksa (çok küçük fiyat) null. */
export function offerBounds(
  reference: bigint,
  rules: Pick<FavoriteOfferRules, 'minDiscountBps' | 'maxDiscountBps'>,
): { readonly min: number; readonly max: number } | null {
  const max = (reference * (FULL - BigInt(rules.minDiscountBps))) / FULL;
  const lowest = reference * (FULL - BigInt(rules.maxDiscountBps));
  const min = (lowest + FULL - 1n) / FULL;
  return min > 0n && min <= max ? { min: Number(min), max: Number(max) } : null;
}
