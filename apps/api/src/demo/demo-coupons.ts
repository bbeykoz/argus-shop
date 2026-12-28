import type { Market } from '@argus/types';
import { getMarketConfig } from '@argus/config';
import type { Database } from '../infra/database-router.js';

const DAY = 86_400_000;
/** Bitmesine bundan az kalan örnek kupon yeniden uzatılır. */
const REFRESH_DAYS = 30;

export interface DemoCoupon {
  readonly code: string;
  /** Mağaza sahibinin kısa adı; yoksa Argus kuponu. */
  readonly store?: string;
  readonly percent?: number;
  /** Ana birim (₺ ya da €). */
  readonly amount?: Readonly<Record<Market, number>>;
  readonly minBasket: Readonly<Record<Market, number>>;
}

/** Yalnızca satın alınabilen ürün satan mağazalar; araç ve konutta kupon anlamsızdır. */
export const DEMO_COUPONS: readonly DemoCoupon[] = [
  { code: 'ARGUS50', amount: { TR: 50, BG: 2 }, minBasket: { TR: 1_000, BG: 40 } },
  { code: 'LODOS15', store: 'lodos', percent: 15, minBasket: { TR: 750, BG: 30 } },
  { code: 'LODOSMODA', store: 'lodos', percent: 25, minBasket: { TR: 4_000, BG: 120 } },
  { code: 'GUZELLIK10', store: 'findik', percent: 10, minBasket: { TR: 300, BG: 15 } },
  {
    code: 'MAHALLE50',
    store: 'mahalle',
    amount: { TR: 50, BG: 3 },
    minBasket: { TR: 400, BG: 20 },
  },
  {
    code: 'VOLT1000',
    store: 'volt',
    amount: { TR: 1_000, BG: 40 },
    minBasket: { TR: 15_000, BG: 500 },
  },
  { code: 'YUVA20', store: 'yuva', percent: 20, minBasket: { TR: 1_500, BG: 50 } },
];

/**
 * Örnek kuponlar: olmayan eklenir, süresi yaklaşan uzatılır; panelden kapatılan kapalı kalır.
 * Eklenen sayısını döner.
 */
export async function writeDemoCoupons(
  db: Pick<Database, 'coupon'>,
  market: Market,
  owners: readonly { readonly id: string; readonly handle: string }[],
  now: Date,
): Promise<number> {
  const { currency, coupons } = getMarketConfig(market);
  const byHandle = new Map(owners.map((owner) => [owner.handle, owner.id]));
  const endsAt = new Date(now.getTime() + coupons.maxDays * DAY);
  const rows = DEMO_COUPONS.filter(({ store }) => !store || byHandle.has(store));
  await db.coupon.updateMany({
    where: {
      code: { in: rows.map(({ code }) => code) },
      disabledAt: null,
      endsAt: { lt: new Date(now.getTime() + REFRESH_DAYS * DAY) },
    },
    data: { endsAt },
  });
  const { count } = await db.coupon.createMany({
    data: rows.map(({ code, store, percent, amount, minBasket }) => ({
      code,
      source: store ? ('STORE' as const) : ('PLATFORM' as const),
      storeUserId: store ? byHandle.get(store)! : null,
      kind: percent ? ('PERCENT' as const) : ('FIXED' as const),
      percentBps: percent ? percent * 100 : null,
      amountMinor: amount ? BigInt(amount[market] * 100) : null,
      minBasketMinor: BigInt(minBasket[market] * 100),
      currency,
      startsAt: now,
      endsAt,
    })),
    skipDuplicates: true,
  });
  return count;
}
