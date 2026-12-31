import {
  GARAGE_FORMS,
  GARAGE_REMINDERS_OF,
  getMarketConfig,
  PRICE_COMPARISONS,
} from '@argus/config';
import type { Market } from '@argus/types';
import type { BenchCorpus } from '../bench/bench-corpus.js';
import { stableId } from '../catalog/seed/stable-id.js';
import { pickFields } from '../garage/garage-rules.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';
import { localDate } from '../orders/deadlines.js';
import { WEEK_MS, weekStart } from '../property-index/index-week.js';
import { peerValues, quantile, roundRough } from '../search/price-insight.js';
import { attrField } from '../search/search-document.js';
import type { DemoListing } from './demo-listings.js';

type Source = Pick<
  DemoListing,
  'sellerId' | 'categoryId' | 'categoryKey' | 'attributes' | 'priceMinor' | 'placeId'
>;

export interface DemoGarageItem {
  readonly item: Prisma.GarageItemUncheckedCreateInput & { readonly id: string };
  readonly values: readonly Prisma.GarageValueCreateManyInput[];
  readonly dates: readonly Prisma.GarageDateCreateManyInput[];
}

/** Son günlere kalan gün: biri çok yakın, biri bu ay, gerisi uzak. */
const DUE_IN = [6, 24, 140, 200] as const;
const HISTORY_WEEKS = 40;
/** Uydurma yıllık artış; gerçek piyasa verisi değildir. */
const GROWTH: Readonly<Record<Market, number>> = { TR: 0.24, BG: 0.06 };
const PICKS = ['vehicles.cars', 'realEstate.housing.sale'] as const;

/**
 * İlanın garajda çıkacak değeri (`PriceInsightService.estimate` hesabının bellekteki karşılığı) ve
 * benzer ilan sayısı; yeterli ilan yoksa null. Geçmişin son noktası bugünkü değerle buluşsun diye.
 */
function valueOf(
  listing: Source,
  peers: readonly Source[],
  pathOf: ReadonlyMap<string, readonly string[]>,
  market: Market,
): { readonly minor: number; readonly count: number } | null {
  const { minSample, maxPerSeller } = getMarketConfig(market).priceInsight;
  const comparison = PRICE_COMPARISONS[listing.categoryKey]!;
  const number = (source: Source, key: string) => Number(source.attributes[key]);
  const placeAt = (source: Source, at: number) => pathOf.get(source.placeId ?? '')?.[at];
  for (const scope of comparison.scopes) {
    const at = scope.place === 'city' ? 0 : 1;
    if (scope.place && !placeAt(listing, at)) continue;
    if (scope.same.some((key) => typeof listing.attributes[key] !== 'string')) continue;
    const found = peers.filter(
      (peer) =>
        scope.same.every((key) => peer.attributes[key] === listing.attributes[key]) &&
        scope.near.every(({ key, by, ratio }) => {
          const own = number(listing, key);
          return Math.abs(number(peer, key) - own) <= (ratio ? own * by : by);
        }) &&
        (!scope.place || placeAt(peer, at) === placeAt(listing, at)),
    );
    const values = peerValues(
      found.map((peer) => ({
        priceMinor: Number(peer.priceMinor),
        sellerId: peer.sellerId,
        attrs: { [attrField('area', 'NUMBER')!]: number(peer, 'area') },
      })),
      comparison.basis,
      maxPerSeller,
    );
    if (values.length < minSample) continue;
    const size = comparison.basis === 'AREA' ? number(listing, 'area') : 1;
    return { minor: quantile(values, 0.5) * size, count: values.length };
  }
  return null;
}

/**
 * Deneme hesabının garajı (ADR-0141): en çok benzeri olan örnek araç ve ev, uydurma değer geçmişi.
 * Yalnızca deneme sunucusunda kullanılır.
 */
export function demoGarage(options: {
  readonly market: Market;
  readonly userId: string;
  readonly listings: readonly Source[];
  readonly places: BenchCorpus['places'];
  readonly now: Date;
}): DemoGarageItem[] {
  const { market, userId, listings, places, now } = options;
  const { currency, timeZone } = getMarketConfig(market);
  const pathOf = new Map(places.map((place) => [place.id, place.path]));
  const week = weekStart(now, timeZone).getTime();
  const today = new Date(`${localDate(now, timeZone)}T00:00:00.000Z`).getTime();
  return PICKS.flatMap((key) => {
    const form = GARAGE_FORMS[key]!;
    const complete = listings.filter(
      (listing) =>
        listing.categoryKey === key &&
        form.required.every((field) => listing.attributes[field] !== undefined) &&
        (form.kind === 'VEHICLE' || listing.placeId),
    );
    const best = complete
      .flatMap((listing) => {
        const value = valueOf(listing, complete, pathOf, market);
        return value ? [{ listing, ...value }] : [];
      })
      .sort((a, b) => b.count - a.count)[0];
    if (!best) return [];
    const { listing: chosen, minor: base } = best;
    const id = stableId(`demo:garage:${market}:${key}`);
    return [
      {
        item: {
          id,
          userId,
          categoryId: chosen.categoryId,
          attributes: pickFields(form, chosen.attributes) as Prisma.InputJsonObject,
          placeId: form.kind === 'HOME' ? (chosen.placeId ?? null) : null,
        },
        values: Array.from({ length: HISTORY_WEEKS }, (_, i) => {
          const ago = i + 1;
          const wave = 1 + 0.012 * Math.sin(ago / 2.5);
          return {
            itemId: id,
            week: new Date(week - ago * WEEK_MS),
            medianMinor: BigInt(roundRough(base * (1 + GROWTH[market]) ** (-ago / 52) * wave)),
            currency,
          };
        }),
        dates: GARAGE_REMINDERS_OF[market][form.kind].map((kind, i) => ({
          itemId: id,
          kind,
          dueOn: new Date(today + DUE_IN[i % DUE_IN.length]! * 86_400_000),
        })),
      },
    ];
  });
}

/** Deneme garajını baştan yazar; kayıt sayısını döner. */
export async function writeDemoGarage(
  db: Database,
  garage: readonly DemoGarageItem[],
): Promise<number> {
  await db.garageItem.deleteMany({ where: { id: { in: garage.map(({ item }) => item.id) } } });
  for (const { item, values, dates } of garage) {
    await db.garageItem.create({ data: item });
    await db.garageValue.createMany({ data: [...values] });
    await db.garageDate.createMany({ data: [...dates] });
  }
  return garage.length;
}
