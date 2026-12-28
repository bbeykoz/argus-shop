import { getMarketConfig, PROPERTY_INDEX_CATEGORIES, type PropertyIndexKind } from '@argus/config';
import type { Market } from '@argus/types';
import type { BenchCorpus } from '../bench/bench-corpus.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';
import { WEEK_MS, weekStart } from '../property-index/index-week.js';
import { quantile } from '../search/price-insight.js';
import { levelOf } from './demo-content.js';
import type { DemoListing } from './demo-listings.js';
import { inChunks } from './in-chunks.js';

const KINDS = Object.entries(PROPERTY_INDEX_CATEGORIES) as [PropertyIndexKind, string][];
/** Uydurma yıllık artış; gerçek piyasa verisi değildir. */
const GROWTH: Readonly<Record<Market, Readonly<Record<PropertyIndexKind, number>>>> = {
  TR: { SALE: 0.31, RENT: 0.38 },
  BG: { SALE: 0.14, RENT: 0.08 },
};

/**
 * Emlak endeksinin örnek geçmişi (ADR-0132): bugünkü örnek ilanların ortancası geriye doğru
 * azalarak haftalara yayılır, küçük dalgalanmalarla. Yalnızca deneme sunucusunda kullanılır.
 */
export function demoIndexPoints(options: {
  readonly market: Market;
  readonly listings: readonly Pick<
    DemoListing,
    'categoryKey' | 'attributes' | 'priceMinor' | 'placeId'
  >[];
  readonly places: BenchCorpus['places'];
  readonly now: Date;
}): Prisma.PropertyIndexPointCreateManyInput[] {
  const { market, listings, places, now } = options;
  const { currency, timeZone, priceInsight } = getMarketConfig(market);
  const { minSample, historyWeeks } = priceInsight.propertyIndex;
  const pathOf = new Map(places.map((place) => [place.id, place.path]));
  const week = weekStart(now, timeZone).getTime();
  return KINDS.flatMap(([kind, key]) => {
    const prices = new Map<string, number[]>();
    for (const { categoryKey, attributes, priceMinor, placeId } of listings) {
      const area = attributes.area;
      if (categoryKey !== key || typeof area !== 'number' || area <= 0) continue;
      const path = (placeId && pathOf.get(placeId)) || [];
      for (const scope of ['all', ...path.slice(0, 2)]) {
        prices.set(scope, [...(prices.get(scope) ?? []), Number(priceMinor) / area]);
      }
    }
    return [...prices]
      .filter(([, values]) => values.length >= minSample)
      .flatMap(([scope, values]) => {
        const median = quantile(
          values.toSorted((a, b) => a - b),
          0.5,
        );
        const phase = levelOf(scope) * 2 * Math.PI;
        return Array.from({ length: historyWeeks + 1 }, (_, ago) => {
          const trend = (1 + GROWTH[market][kind]) ** (-ago / 52);
          const wave = 1 + 0.015 * Math.min(1, ago / 4) * Math.sin(ago / 3 + phase);
          return {
            scope,
            kind,
            week: new Date(week - ago * WEEK_MS),
            medianMinor: BigInt(Math.round(median * trend * wave)),
            currency,
            count: values.length,
          };
        });
      });
  });
}

/** Geçmişi baştan yazar; yazılan kayıt sayısını döner. */
export async function writeDemoIndex(
  db: Database,
  points: readonly Prisma.PropertyIndexPointCreateManyInput[],
): Promise<number> {
  await db.propertyIndexPoint.deleteMany();
  await inChunks(points, 2_000, (data) => db.propertyIndexPoint.createMany({ data: [...data] }));
  return points.length;
}
