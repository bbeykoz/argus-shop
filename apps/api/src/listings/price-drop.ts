import type { StoresConfig } from '@argus/config';

const DAY_MS = 86_400_000;

export interface PriceChange {
  readonly oldPriceMinor: bigint;
  readonly newPriceMinor: bigint;
  readonly createdAt: Date;
}

/** İlanın fiyatı ve yayın geçmişi (durum geçişleri, eskiden yeniye). */
export interface PricedListing {
  readonly priceMinor: bigint | null;
  readonly publishedAt: Date | null;
  readonly events: readonly { readonly toStatus: string; readonly createdAt: Date }[];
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
 * İndirilen fiyat en az `minHeldDays` gün sürmüş olmalıdır. Süreler yalnızca ilan yayındayken
 * işler: gizliyken yükseltilen ve kimsenin görmediği fiyat referans olmaz. Art arda indirimlerde
 * ilk indirimden önceki fiyat geçerlidir; onun süresi dolunca son indirimler kendi başına
 * değerlendirilir. `changes` eskiden yeniye sıralıdır.
 */
export function priceDrop(
  changes: readonly PriceChange[],
  listing: PricedListing,
  rules: StoresConfig['priceDrop'],
  now: Date,
): PriceDrop | null {
  const { priceMinor, publishedAt } = listing;
  if (priceMinor === null || publishedAt === null) return null;
  const live = liveTime(listing.events, publishedAt);
  /** Değişiklikten önceki fiyatın başlangıcı. */
  const since = (i: number) => (i > 0 ? changes[i - 1]!.createdAt : publishedAt).getTime();
  let first = changes.length;
  while (first > 0 && changes[first - 1]!.newPriceMinor < changes[first - 1]!.oldPriceMinor) {
    first -= 1;
  }
  for (let i = first; i < changes.length; i += 1) {
    const change = changes[i]!;
    const at = change.createdAt.getTime();
    const until = new Date(at + rules.windowDays * DAY_MS);
    if (until <= now || live(since(i), at) < rules.minHeldDays * DAY_MS) continue;
    let reference = change.oldPriceMinor;
    for (let j = i - 1; j >= 0; j -= 1) {
      const end = changes[j]!.createdAt.getTime();
      if (live(end, at) >= rules.referenceDays * DAY_MS) break;
      const price = changes[j]!.oldPriceMinor;
      if (price < reference && live(since(j), end) > 0) reference = price;
    }
    if (priceMinor * 100n > reference * BigInt(100 - rules.minPercent)) continue;
    return { from: Number(reference), until };
  }
  return null;
}

/** Düşüşün yüzdesi (aşağı yuvarlanır: kartta yazan oran düşüşten büyük olamaz). */
export const dropPercent = (from: number, price: number): number =>
  Math.floor(((from - price) * 100) / from);

/** İki an arasında ilanın yayında geçirdiği süre. Geçmişi olmayan ilan yayın tarihinden beri. */
function liveTime(events: PricedListing['events'], publishedAt: Date) {
  const periods: [from: number, to: number][] = [];
  let open: number | null = null;
  for (const { toStatus, createdAt } of events) {
    if (toStatus === 'ACTIVE') open ??= createdAt.getTime();
    else if (open !== null) {
      periods.push([open, createdAt.getTime()]);
      open = null;
    }
  }
  if (open !== null) periods.push([open, Infinity]);
  if (periods.length === 0) periods.push([publishedAt.getTime(), Infinity]);
  return (from: number, to: number) =>
    periods.reduce(
      (total, [start, end]) => total + Math.max(0, Math.min(to, end) - Math.max(from, start)),
      0,
    );
}
