import { getMarketConfig, type MultiBuyRule } from '@argus/config';
import type { Market } from '@argus/types';
import type { Database } from '../infra/database-router.js';

const DAY = 86_400_000;
/** Bitmesine bundan az kalan örnek kampanya yeniden uzatılır. */
const REFRESH_DAYS = 30;

export interface DemoMultiBuy extends MultiBuyRule {
  /** Mağaza sahibinin kısa adı. */
  readonly store: string;
  readonly categoryKey: string | null;
}

const buyPay = (minQuantity: number, payQuantity: number) =>
  ({ kind: 'BUY_PAY', minQuantity, payQuantity, percentBps: null }) as const;
const atLeast = (minQuantity: number, percent: number) =>
  ({ kind: 'QUANTITY', minQuantity, payQuantity: null, percentBps: percent * 100 }) as const;

/** İki tür de görünsün; araç, konut ve dijital ürün satan mağazada kampanya olmaz. */
export const DEMO_MULTI_BUYS: readonly DemoMultiBuy[] = [
  { store: 'lodos', categoryKey: 'fashion', ...buyPay(3, 2) },
  { store: 'findik', categoryKey: null, ...atLeast(3, 15) },
  { store: 'mahalle', categoryKey: null, ...buyPay(4, 3) },
  { store: 'yuva', categoryKey: null, ...atLeast(2, 10) },
];

/**
 * Örnek kampanyalar: kampanyası hiç olmayan mağazaya eklenir, süresi yaklaşan uzatılır. Panelden
 * kapatılan kapalı kalır. Eklenen sayısını döner.
 */
export async function writeDemoMultiBuys(
  db: Pick<Database, 'multiBuy'>,
  market: Market,
  owners: readonly { readonly id: string; readonly handle: string }[],
  now: Date,
): Promise<number> {
  const byHandle = new Map(owners.map((owner) => [owner.handle, owner.id]));
  const endsAt = new Date(now.getTime() + getMarketConfig(market).multiBuy.maxDays * DAY);
  const rows = DEMO_MULTI_BUYS.flatMap(({ store, ...rule }) => {
    const storeUserId = byHandle.get(store);
    return storeUserId ? [{ storeUserId, ...rule, startsAt: now, endsAt }] : [];
  });
  const where = { storeUserId: { in: rows.map((row) => row.storeUserId) } };
  await db.multiBuy.updateMany({
    where: {
      ...where,
      disabledAt: null,
      endsAt: { lt: new Date(now.getTime() + REFRESH_DAYS * DAY) },
    },
    data: { endsAt },
  });
  const existing = await db.multiBuy.findMany({ where, select: { storeUserId: true } });
  const known = new Set(existing.map((row) => row.storeUserId));
  const { count } = await db.multiBuy.createMany({
    data: rows.filter((row) => !known.has(row.storeUserId)),
  });
  return count;
}
