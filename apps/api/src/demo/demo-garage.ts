import { GARAGE_FORMS, GARAGE_REMINDERS_OF, getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { stableId } from '../catalog/seed/stable-id.js';
import { pickFields } from '../garage/garage-rules.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';
import { localDate } from '../orders/deadlines.js';
import { WEEK_MS, weekStart } from '../property-index/index-week.js';
import { quantile, roundRough } from '../search/price-insight.js';
import type { DemoListing } from './demo-listings.js';

type Source = Pick<
  DemoListing,
  'categoryId' | 'categoryKey' | 'attributes' | 'priceMinor' | 'placeId'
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
const PICKS = [
  { key: 'vehicles.cars', same: ['brand', 'series'] },
  { key: 'realEstate.housing.sale', same: ['rooms'] },
] as const;

/**
 * Deneme hesabının garajı (ADR-0141): en çok benzeri olan örnek araç ve ev, uydurma değer geçmişi.
 * Yalnızca deneme sunucusunda kullanılır.
 */
export function demoGarage(options: {
  readonly market: Market;
  readonly userId: string;
  readonly listings: readonly Source[];
  readonly now: Date;
}): DemoGarageItem[] {
  const { market, userId, listings, now } = options;
  const { currency, timeZone } = getMarketConfig(market);
  const week = weekStart(now, timeZone).getTime();
  const today = new Date(`${localDate(now, timeZone)}T00:00:00.000Z`).getTime();
  return PICKS.flatMap(({ key, same }) => {
    const form = GARAGE_FORMS[key]!;
    const complete = listings.filter(
      (listing) =>
        listing.categoryKey === key &&
        form.required.every((field) => listing.attributes[field] !== undefined) &&
        (form.kind === 'VEHICLE' || listing.placeId),
    );
    const groups = new Map<string, Source[]>();
    for (const listing of complete) {
      const group = same.map((field) => String(listing.attributes[field])).join('|');
      groups.set(group, [...(groups.get(group) ?? []), listing]);
    }
    const peers = [...groups.values()].sort((a, b) => b.length - a.length)[0];
    const chosen = peers?.[0];
    if (!peers || !chosen) return [];
    const base = quantile(
      peers.map((listing) => Number(listing.priceMinor)).sort((a, b) => a - b),
      0.5,
    );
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
