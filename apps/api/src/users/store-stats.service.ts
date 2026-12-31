import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';

/**
 * Satıcı kaynaklı başarısızlık olayları (Faz 6h, ADR-0043): satıcı iptali, teslim veya kargolama
 * süresinin aşılmasıyla otomatik iade, kapıda ödemede süre aşımı, destek görevlisinin hesabı
 * reddetmesi, uyuşmazlığın tam iadeyle kapanması (kabul, yanıtsızlık, hakem; Faz 7). Alıcının
 * iptali yalnızca teslim süresi geçtikten sonra (elden teslim dışında, kural bunu şart koşar)
 * satıcı kaynaklı sayılır.
 */
export const SELLER_FAULT_EVENTS = [
  'cancelledBySeller',
  'codCancelledBySeller',
  'autoRefunded',
  'codExpired',
  'mediationRejected',
  'disputeRefunded',
  'recoveryRefunded',
  'riskRejected',
] as const;

/** Satıcı yüzünden tamamlanmayan sipariş (`o`: "Order" satırı). */
export const FAILED_BY_SELLER = Prisma.sql`o."status" IN ('CANCELLED', 'REFUNDED') AND EXISTS (
  SELECT 1 FROM "OrderEvent" e
  WHERE e."orderId" = o."id" AND (
    e."event" IN (${Prisma.join(SELLER_FAULT_EVENTS)})
    OR (e."event" = 'cancelledByBuyer' AND o."fulfillment" <> 'PICKUP')
  )
)`;

/** Veritabanından gelen ham sayımlar (süreler saniye). */
export interface StoreStatsRow {
  /** Açılıştan bugüne tamamlanan satış; ötekiler son `windowDays` günündür. */
  readonly totalSales: number;
  readonly completed: number;
  readonly failed: number;
  readonly digitalCount: number;
  readonly digitalSeconds: number | null;
  readonly physicalCount: number;
  readonly physicalSeconds: number | null;
}

/** Mağaza sayfasındaki istatistikler; yeterli sipariş yoksa ilgili değer null. */
export interface StoreStats {
  readonly windowDays: number;
  /** Açılıştan bugüne tamamlanan satış. */
  readonly totalSales: number;
  readonly completedSales: number;
  /** Başarılı teslim oranı (0–1). */
  readonly successRate: number | null;
  /** Dijitalde ödeme → teslim ortalaması (dakika). */
  readonly digitalDeliveryMinutes: number | null;
  /** Fizikselde ödeme (kapıda ödemede sipariş) → kargolama ortalaması (dakika). */
  readonly shippingMinutes: number | null;
}

/** Ham sayımlardan gösterilecek değerler: oran ve süreler en az `minOrders` siparişle. */
export function storeStats(
  row: StoreStatsRow,
  rules: { readonly windowDays: number; readonly minOrders: number },
): StoreStats {
  const closed = row.completed + row.failed;
  const minutes = (count: number, seconds: number | null) =>
    count >= rules.minOrders && seconds !== null ? Math.max(1, Math.round(seconds / 60)) : null;
  return {
    windowDays: rules.windowDays,
    totalSales: row.totalSales,
    completedSales: row.completed,
    successRate:
      closed >= rules.minOrders ? Math.round((row.completed / closed) * 1000) / 1000 : null,
    digitalDeliveryMinutes: minutes(row.digitalCount, row.digitalSeconds),
    shippingMinutes: minutes(row.physicalCount, row.physicalSeconds),
  };
}

const cacheKey = (market: Market, sellerId: string) => `store-stats:2:${market}:${sellerId}`;

/**
 * Satıcı mağaza sayfasının istatistikleri: son `windowDays` günde açılan siparişlerden tek
 * sorguyla (satıcı + oluşturma dizini). Sonuç Redis'te `cacheMinutes` tutulur; Redis yoksa her
 * istekte hesaplanır.
 */
@Injectable()
export class StoreStatsService {
  private readonly logger = new Logger(StoreStatsService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly redis: RedisService,
  ) {}

  async forSeller(market: Market, sellerId: string, now = new Date()): Promise<StoreStats> {
    const rules = getMarketConfig(market).storeStats;
    const key = cacheKey(market, sellerId);
    const cached = await this.safely(async () => (await this.redis.ready()).get(key));
    if (cached) return JSON.parse(cached) as StoreStats;
    const since = new Date(now.getTime() - rules.windowDays * 86_400_000);
    const stats = storeStats(await this.query(market, sellerId, since), rules);
    await this.safely(async () =>
      (await this.redis.ready()).set(key, JSON.stringify(stats), 'EX', rules.cacheMinutes * 60),
    );
    return stats;
  }

  private async query(market: Market, sellerId: string, since: Date): Promise<StoreStatsRow> {
    const digital = Prisma.sql`o."fulfillment" = 'DIGITAL' AND o."paidAt" IS NOT NULL
      AND o."deliveredAt" IS NOT NULL`;
    const physical = Prisma.sql`o."fulfillment" IN ('SHIPPING', 'CASH_ON_DELIVERY')
      AND o."shippedAt" IS NOT NULL`;
    const rows = await this.databases.db(market).$queryRaw<StoreStatsRow[]>`
      SELECT
        count(*) FILTER (WHERE o."status" = 'COMPLETED')::int AS "completed",
        (SELECT count(*) FROM "Order" done
          WHERE done."sellerId" = ${sellerId}::uuid AND done."status" = 'COMPLETED')::int
          AS "totalSales",
        count(*) FILTER (WHERE ${FAILED_BY_SELLER})::int AS "failed",
        count(*) FILTER (WHERE ${digital})::int AS "digitalCount",
        (avg(extract(epoch FROM o."deliveredAt" - o."paidAt")) FILTER (WHERE ${digital}))::float8
          AS "digitalSeconds",
        count(*) FILTER (WHERE ${physical})::int AS "physicalCount",
        (avg(extract(epoch FROM o."shippedAt" - coalesce(o."paidAt", o."createdAt")))
          FILTER (WHERE ${physical}))::float8 AS "physicalSeconds"
      FROM "Order" o
      WHERE o."sellerId" = ${sellerId}::uuid AND o."createdAt" >= ${since}`;
    return (
      rows[0] ?? {
        totalSales: 0,
        completed: 0,
        failed: 0,
        digitalCount: 0,
        digitalSeconds: null,
        physicalCount: 0,
        physicalSeconds: null,
      }
    );
  }

  private async safely<T>(work: () => Promise<T>): Promise<T | null> {
    try {
      return await work();
    } catch (error) {
      this.logger.warn(`Mağaza istatistiği önbelleği kullanılamadı: ${String(error)}`);
      return null;
    }
  }
}
