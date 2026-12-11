import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { localDate, startOfLocalDay } from '../orders/deadlines.js';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
export const DEFAULT_RANGE_DAYS = 30;
export const MAX_RANGE_DAYS = 366;

/** Pano serileri: hangi hesabın hangi yöndeki hareketi (ADR-0030 işaret kuralı). */
export const SERIES = [
  'collections',
  'payouts',
  'commission',
  'promotions',
  'subscriptions',
  'refunds',
  'cod',
] as const;
export type Series = (typeof SERIES)[number];

interface DailyRow {
  readonly day: string;
  readonly type: string;
  readonly inflow: bigint | null;
  readonly net: bigint | null;
}

interface BalanceRow {
  readonly type: string;
  readonly balance: bigint | null;
}

export interface DayRange {
  readonly from: string;
  readonly to: string;
}

/** Takvim günü ekler (`YYYY-MM-DD`; saat dilimi yok, öğlen UTC üzerinden). */
export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T12:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Yerel günün başlangıcı (UTC anı). Öğlen UTC, TR ve BG'de aynı yerel güne düşer. */
function dayStart(day: string, timeZone: string): Date {
  return startOfLocalDay(new Date(`${day}T12:00:00Z`), timeZone);
}

const isDay = (value: string | undefined): value is string =>
  typeof value === 'string' && DAY.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));

/**
 * Dönem: varsayılan son 30 gün (bugün dahil, marketin yerel günü). Ters veya 366 günden uzun
 * aralık düzeltilir; gelecek gün bugüne çekilir.
 */
export function resolveRange(
  input: Partial<DayRange>,
  timeZone: string,
  now = new Date(),
): DayRange {
  const today = localDate(now, timeZone);
  let to = isDay(input.to) && input.to < today ? input.to : today;
  let from = isDay(input.from) ? input.from : addDays(to, -(DEFAULT_RANGE_DAYS - 1));
  if (from > to) [from, to] = [to, from];
  if (from < addDays(to, -(MAX_RANGE_DAYS - 1))) from = addDays(to, -(MAX_RANGE_DAYS - 1));
  return { from, to };
}

const num = (value: bigint | null | undefined) => Number(value ?? 0n);

/**
 * Finans panosu (Faz 8b, ADR-0053). Tutarlar defterden hesaplanır, saklanmaz:
 * - tahsilat: bloke hesabına giriş (`ESCROW` artı)
 * - satıcıya aktarım: IBAN'a gönderilen (`PAYOUTS_SENT` artı)
 * - komisyon geliri: `PLATFORM_COMMISSION` net değişim (iadede düşülen komisyon dahil)
 * - doping geliri: `PROMOTION_REVENUE` net değişim (Faz 8e; kart ve cüzdan)
 * - abonelik geliri: `SUBSCRIPTION_REVENUE` net değişim (Faz 8f)
 * - iade: `REFUNDS` artı
 * - kapıda ödeme: kuryenin satıcıya aktardığı (`COD_COURIER` artı; platform dışı nakit)
 * İade oranı tutara (iade / tahsilat) ve siparişe (iade edilen / sonuçlanan) göre verilir.
 */
@Injectable()
export class FinanceDashboardService {
  constructor(private readonly databases: DatabaseRouter) {}

  async overview(market: Market, input: Partial<DayRange>, now = new Date()) {
    const { timeZone, currency } = getMarketConfig(market);
    const range = resolveRange(input, timeZone, now);
    const from = dayStart(range.from, timeZone);
    const to = dayStart(addDays(range.to, 1), timeZone);
    const db = this.databases.db(market);

    const [daily, balances, orders, reviewWithdrawals, failedCommands, failedPayouts, issues] =
      await Promise.all([
        db.$queryRaw<DailyRow[]>(Prisma.sql`
          SELECT to_char((e."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day,
                 a.type::text AS type,
                 SUM(CASE WHEN p."amountMinor" > 0 THEN p."amountMinor" ELSE 0 END) AS inflow,
                 SUM(p."amountMinor") AS net
          FROM "Posting" p
          JOIN "JournalEntry" e ON e.id = p."entryId"
          JOIN "LedgerAccount" a ON a.id = p."accountId"
          WHERE e."createdAt" >= ${from} AND e."createdAt" < ${to}
            AND a.type::text IN ('ESCROW', 'PAYOUTS_SENT', 'PLATFORM_COMMISSION', 'PROMOTION_REVENUE', 'SUBSCRIPTION_REVENUE', 'REFUNDS', 'COD_COURIER')
          GROUP BY 1, 2
          ORDER BY 1`),
        db.$queryRaw<BalanceRow[]>(Prisma.sql`
          SELECT a.type::text AS type, SUM(p."amountMinor") AS balance
          FROM "Posting" p
          JOIN "LedgerAccount" a ON a.id = p."accountId"
          WHERE a.type::text IN ('ESCROW', 'SELLER_AVAILABLE', 'SELLER_PAYOUTS')
          GROUP BY 1`),
        this.orderOutcomes(market, from, to),
        db.withdrawal.count({ where: { status: 'REVIEW' } }),
        db.paymentCommand.count({ where: { status: 'FAILED' } }),
        db.withdrawal.count({ where: { status: 'FAILED', updatedAt: { gte: from, lt: to } } }),
        db.reconciliationIssue.count({ where: { resolvedAt: null } }),
      ]);

    const days: string[] = [];
    for (let d = range.from; d <= range.to; d = addDays(d, 1)) days.push(d);
    const empty = (): Record<Series, number> => ({
      collections: 0,
      payouts: 0,
      commission: 0,
      promotions: 0,
      subscriptions: 0,
      refunds: 0,
      cod: 0,
    });
    const byDay = new Map(days.map((d) => [d, empty()]));
    for (const row of daily) {
      const target = byDay.get(row.day);
      if (!target) continue;
      if (row.type === 'ESCROW') target.collections += num(row.inflow);
      if (row.type === 'PAYOUTS_SENT') target.payouts += num(row.inflow);
      if (row.type === 'PLATFORM_COMMISSION') target.commission += num(row.net);
      if (row.type === 'PROMOTION_REVENUE') target.promotions += num(row.net);
      if (row.type === 'SUBSCRIPTION_REVENUE') target.subscriptions += num(row.net);
      if (row.type === 'REFUNDS') target.refunds += num(row.inflow);
      if (row.type === 'COD_COURIER') target.cod += num(row.inflow);
    }
    const totals = empty();
    for (const values of byDay.values()) {
      for (const key of SERIES) totals[key] += values[key];
    }
    const balance = (type: string) => num(balances.find((b) => b.type === type)?.balance);
    const money = (amountMinor: number) => ({ amountMinor, currency });
    const settled = orders.completed + orders.refunded;

    return {
      range,
      currency,
      snapshot: {
        escrow: money(balance('ESCROW')),
        sellerAvailable: money(balance('SELLER_AVAILABLE')),
        payoutsInProgress: money(balance('SELLER_PAYOUTS')),
      },
      totals: Object.fromEntries(SERIES.map((k) => [k, money(totals[k])])) as Record<
        Series,
        { amountMinor: number; currency: string }
      >,
      refundRate: {
        /** Baz puan (1/10000); tahsilat yoksa null. */
        byAmount:
          totals.collections > 0
            ? Math.round((totals.refunds * 10_000) / totals.collections)
            : null,
        byOrders: settled > 0 ? Math.round((orders.refunded * 10_000) / settled) : null,
        refundedOrders: orders.refunded,
        settledOrders: settled,
      },
      daily: days.map((day) => ({ day, ...byDay.get(day)! })),
      alerts: {
        withdrawalsInReview: reviewWithdrawals,
        failedCommands,
        failedPayouts,
        openReconciliationIssues: issues,
      },
    };
  }

  /** Dönemde sonuçlanan siparişler: tamamlanan ve iade edilen (sipariş başına bir kez). */
  private async orderOutcomes(market: Market, from: Date, to: Date) {
    const rows = await this.databases.db(market).$queryRaw<{ to: string; count: bigint }[]>(
      Prisma.sql`
        SELECT ev."to"::text AS "to", COUNT(DISTINCT ev."orderId") AS count
        FROM "OrderEvent" ev
        WHERE ev."to"::text IN ('COMPLETED', 'REFUNDED')
          AND ev."createdAt" >= ${from} AND ev."createdAt" < ${to}
        GROUP BY 1`,
    );
    const count = (status: string) => num(rows.find((r) => r.to === status)?.count);
    return { completed: count('COMPLETED'), refunded: count('REFUNDED') };
  }
}
