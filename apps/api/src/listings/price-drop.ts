import type { StoresConfig } from '@argus/config';

const DAY_MS = 86_400_000;

export interface PriceChange {
  readonly oldPriceMinor: bigint;
  readonly newPriceMinor: bigint;
  readonly createdAt: Date;
}

export interface PriceDrop {
  /** Üstü çizili gösterilen fiyat (kuruş/cent). */
  readonly from: number;
  /** Rozetin ve "Fiyatı Düşenler" süzgecinin bitişi. */
  readonly until: Date;
}

/**
 * Mağaza ürününde gerçek fiyat düşüşü (giydirme d3, ADR-0101). Karşılaştırılan fiyat, indirimden
 * önceki `referenceDays` günün en düşüğüdür: fiyatı önce şişirip sonra "indirmek" düşüş sayılmaz.
 * İndirilen fiyat en az `minHeldDays` gün sürmüş olmalıdır. Art arda indirimlerde ilk indirimden
 * önceki fiyat geçerlidir; onun süresi dolunca son indirimler kendi başına değerlendirilir.
 * `changes` eskiden yeniye sıralıdır.
 */
export function priceDrop(
  changes: readonly PriceChange[],
  listing: { readonly priceMinor: bigint | null; readonly publishedAt: Date | null },
  rules: StoresConfig['priceDrop'],
  now: Date,
): PriceDrop | null {
  const { priceMinor, publishedAt } = listing;
  if (priceMinor === null || publishedAt === null) return null;
  let first = changes.length;
  while (first > 0 && changes[first - 1]!.newPriceMinor < changes[first - 1]!.oldPriceMinor) {
    first -= 1;
  }
  for (let i = first; i < changes.length; i += 1) {
    const change = changes[i]!;
    const at = change.createdAt.getTime();
    const until = new Date(at + rules.windowDays * DAY_MS);
    if (until <= now) continue;
    const heldSince = (i > 0 ? changes[i - 1]!.createdAt : publishedAt).getTime();
    if (at - heldSince < rules.minHeldDays * DAY_MS) continue;
    const windowStart = at - rules.referenceDays * DAY_MS;
    let reference = change.oldPriceMinor;
    for (let j = i - 1; j >= 0 && changes[j]!.createdAt.getTime() > windowStart; j -= 1) {
      if (changes[j]!.oldPriceMinor < reference) reference = changes[j]!.oldPriceMinor;
    }
    if (priceMinor * 100n > reference * BigInt(100 - rules.minPercent)) continue;
    return { from: Number(reference), until };
  }
  return null;
}
