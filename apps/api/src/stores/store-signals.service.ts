import {
  getMarketConfig,
  sellerLevel,
  type SellerLevel,
  type SellerLevelRule,
  type StoresConfig,
} from '@argus/config';
import type { Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';
import { reviewStats } from '../reviews/review-rules.js';
import { FAILED_BY_SELLER, storeStats } from '../users/store-stats.service.js';

/** Kart ve mağaza sayfasındaki mağaza sinyalleri (giydirme d1, ADR-0099). */
export interface StoreSignal {
  /** Ortalama puan (yeterli yorumla); yoksa null. */
  readonly rating: number | null;
  readonly reviewCount: number;
  /** Kimliği doğrulanmış satıcı (KYC 2 ve üstü): mavi tik. */
  readonly verified: boolean;
  /** Ortalama kargolama (dijitalde teslim) süresi eşik altında. */
  readonly fast: boolean;
  /** Açılıştan bugüne tamamlanan satış. */
  readonly sales: number;
  /** Satıcı seviyesi (ADR-0129); koşulu tutmayanda null. */
  readonly level: SellerLevel | null;
}

/** Veritabanından mağaza başına ham değerler (süreler saniye). */
export interface StoreSignalRow {
  readonly id: string;
  readonly kycLevel: number;
  readonly ratings: readonly { readonly rating: number; readonly count: number }[] | null;
  readonly digitalCount: number | null;
  readonly digitalSeconds: number | null;
  readonly physicalCount: number | null;
  readonly physicalSeconds: number | null;
  readonly totalSales: number | null;
  readonly completed: number | null;
  readonly failed: number | null;
}

export type StoreSignalFilter = 'topRated' | 'fast';

interface Rules {
  readonly reviews: { readonly minCount: number };
  readonly storeStats: { readonly windowDays: number; readonly minOrders: number };
  readonly signals: StoresConfig['signals'];
  readonly sellerLevels: readonly SellerLevelRule[];
}

/** Ham satırdan sinyal: puan `reviewStats`, süreler `storeStats` kurallarıyla. */
export function toSignal(row: StoreSignalRow, rules: Rules): StoreSignal {
  const rating = reviewStats(row.ratings ?? [], rules.reviews);
  const stats = storeStats(
    {
      totalSales: row.totalSales ?? 0,
      completed: row.completed ?? 0,
      failed: row.failed ?? 0,
      digitalCount: row.digitalCount ?? 0,
      digitalSeconds: row.digitalSeconds,
      physicalCount: row.physicalCount ?? 0,
      physicalSeconds: row.physicalSeconds,
    },
    rules.storeStats,
  );
  const limit = rules.signals.fastShippingHours * 60;
  const minutes = [stats.shippingMinutes, stats.digitalDeliveryMinutes].filter(
    (m): m is number => m !== null,
  );
  return {
    rating: rating.average,
    reviewCount: rating.count,
    verified: row.kycLevel >= 2,
    fast: minutes.length > 0 && minutes.every((m) => m <= limit),
    sales: stats.totalSales,
    level: sellerLevel({ ...stats, rating: rating.average }, rules.sellerLevels),
  };
}

/** Süzgece uyan mağaza: "Yüksek puanlı" eşik ve üstü puan; "Hızlı teslimat" `fast`. */
export function matches(signal: StoreSignal, filter: StoreSignalFilter, rules: Rules): boolean {
  return filter === 'fast'
    ? signal.fast
    : signal.rating !== null && signal.rating >= rules.signals.topRatedMin;
}

const cacheKey = (market: Market) => `store-signals:2:${market}`;

/**
 * Etkin mağazaların sinyalleri (giydirme d1, ADR-0099). Saklanmaz; marketteki bütün etkin
 * mağazalar için tek sorguyla hesaplanır ve Redis'te `signals.cacheMinutes` tutulur. Redis
 * yoksa her istekte hesaplanır. Etkin olmayan mağazanın sinyali yoktur.
 */
@Injectable()
export class StoreSignalsService {
  private readonly logger = new Logger(StoreSignalsService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly redis: RedisService,
  ) {}

  /** Verilen satıcılardan etkin mağazası olanların sinyalleri. */
  async forSellers(market: Market, sellerIds: readonly string[]) {
    if (sellerIds.length === 0) return new Map<string, StoreSignal>();
    let all = await this.all(market);
    // Önbellekten sonra açılan mağaza: süre dolmasını beklemeden yeniden hesaplanır.
    if (sellerIds.some((id) => !all.has(id))) all = await this.compute(market);
    return new Map(
      sellerIds.flatMap((id) => {
        const signal = all.get(id);
        return signal ? [[id, signal] as const] : [];
      }),
    );
  }

  /** Süzgece uyan etkin mağaza satıcıları. */
  async qualifying(market: Market, filter: StoreSignalFilter): Promise<string[]> {
    const rules = this.rules(market);
    return [...(await this.all(market))]
      .filter(([, signal]) => matches(signal, filter, rules))
      .map(([id]) => id);
  }

  private rules(market: Market): Rules {
    const config = getMarketConfig(market);
    return {
      reviews: config.reviews,
      storeStats: config.storeStats,
      signals: config.stores.signals,
      sellerLevels: config.sellerLevels,
    };
  }

  private async all(market: Market): Promise<Map<string, StoreSignal>> {
    const cached = await this.safely(async () => (await this.redis.ready()).get(cacheKey(market)));
    return cached ? new Map(JSON.parse(cached) as [string, StoreSignal][]) : this.compute(market);
  }

  private async compute(market: Market, now = new Date()): Promise<Map<string, StoreSignal>> {
    const rules = this.rules(market);
    const rows = await this.query(market, now, rules.storeStats.windowDays);
    const entries = rows.map((row) => [row.id, toSignal(row, rules)] as [string, StoreSignal]);
    await this.safely(async () =>
      (await this.redis.ready()).set(
        cacheKey(market),
        JSON.stringify(entries),
        'EX',
        rules.signals.cacheMinutes * 60,
      ),
    );
    return new Map(entries);
  }

  private query(market: Market, now: Date, windowDays: number): Promise<StoreSignalRow[]> {
    const since = new Date(now.getTime() - windowDays * 86_400_000);
    return this.databases.db(market).$queryRaw<StoreSignalRow[]>`
      WITH active AS (
        SELECT s."userId", u."kycLevel"
        FROM "Store" s
        JOIN "User" u ON u."id" = s."userId"
        WHERE u."status" IN ('ACTIVE', 'RESTRICTED') AND EXISTS (
          SELECT 1 FROM "StoreSubscription" sub
          WHERE sub."userId" = s."userId" AND sub."cancelledAt" IS NULL AND sub."endsAt" > ${now}
        )
      ),
      ratings AS (
        SELECT r."sellerId", json_agg(json_build_object('rating', r."rating", 'count', r."count"))
          AS "ratings"
        FROM (
          SELECT rv."sellerId", rv."rating", count(*)::int AS "count"
          FROM "Review" rv JOIN active a ON a."userId" = rv."sellerId"
          WHERE rv."status" = 'PUBLISHED'
          GROUP BY rv."sellerId", rv."rating"
        ) r
        GROUP BY r."sellerId"
      ),
      speeds AS (
        SELECT o."sellerId",
          count(*) FILTER (WHERE o."fulfillment" = 'DIGITAL' AND o."paidAt" IS NOT NULL
            AND o."deliveredAt" IS NOT NULL)::int AS "digitalCount",
          (avg(extract(epoch FROM o."deliveredAt" - o."paidAt")) FILTER (
            WHERE o."fulfillment" = 'DIGITAL' AND o."paidAt" IS NOT NULL
              AND o."deliveredAt" IS NOT NULL))::float8 AS "digitalSeconds",
          count(*) FILTER (WHERE o."fulfillment" IN ('SHIPPING', 'CASH_ON_DELIVERY')
            AND o."shippedAt" IS NOT NULL)::int AS "physicalCount",
          (avg(extract(epoch FROM o."shippedAt" - coalesce(o."paidAt", o."createdAt"))) FILTER (
            WHERE o."fulfillment" IN ('SHIPPING', 'CASH_ON_DELIVERY')
              AND o."shippedAt" IS NOT NULL))::float8 AS "physicalSeconds",
          count(*) FILTER (WHERE o."status" = 'COMPLETED')::int AS "completed",
          count(*) FILTER (WHERE ${FAILED_BY_SELLER})::int AS "failed"
        FROM "Order" o JOIN active a ON a."userId" = o."sellerId"
        WHERE o."createdAt" >= ${since}
        GROUP BY o."sellerId"
      ),
      sales AS (
        SELECT o."sellerId", count(*)::int AS "totalSales"
        FROM "Order" o JOIN active a ON a."userId" = o."sellerId"
        WHERE o."status" = 'COMPLETED'
        GROUP BY o."sellerId"
      )
      SELECT a."userId" AS "id", a."kycLevel", r."ratings", sp."digitalCount", sp."digitalSeconds",
        sp."physicalCount", sp."physicalSeconds", sp."completed", sp."failed", sa."totalSales"
      FROM active a
      LEFT JOIN ratings r ON r."sellerId" = a."userId"
      LEFT JOIN speeds sp ON sp."sellerId" = a."userId"
      LEFT JOIN sales sa ON sa."sellerId" = a."userId"`;
  }

  private async safely<T>(work: () => Promise<T>): Promise<T | null> {
    try {
      return await work();
    } catch (error) {
      this.logger.warn(`Mağaza sinyali önbelleği kullanılamadı: ${String(error)}`);
      return null;
    }
  }
}
