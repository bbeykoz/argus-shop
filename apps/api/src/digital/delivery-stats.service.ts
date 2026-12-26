import { getMarketConfig, type DigitalConfig } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service.js';
import { Prisma, type DigitalDelivery } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';

const DAY_MS = 86_400_000;
/** "Son teslimatlar" bandındaki en çok satır. */
export const RECENT_DELIVERIES = 12;

/** Teslim süresi istenen dijital ilan. */
export interface DeliveryTarget {
  readonly id: string;
  readonly sellerId: string;
  readonly categoryId: string;
  readonly delivery: DigitalDelivery;
}

/** Kartta ve ilan sayfasında teslim süresi (giydirme e2, ADR-0107). */
export interface DeliveryTime {
  /** Kodlu ilan: ödemeden hemen sonra otomatik teslim. */
  readonly instant: boolean;
  /** Gerçek teslimlerin ortancası (saniye); az veride null. */
  readonly medianSeconds: number | null;
}

/** Bir ilanın ham sayıları: kendi teslimleri ve satıcının aynı türdeki teslimleri. */
export interface DeliveryStatsRow {
  readonly id: string;
  readonly ownCount: number | null;
  readonly ownMedian: number | null;
  readonly alikeCount: number | null;
  readonly alikeMedian: number | null;
}

/** Önce ilanın kendi teslimleri; yeterli değilse satıcının aynı türdekileri; o da azsa null. */
export function medianSeconds(
  row: DeliveryStatsRow | undefined,
  rules: Pick<DigitalConfig['deliveryStats'], 'minOrders'>,
): number | null {
  if (!row) return null;
  const enough = (count: number | null, median: number | null) =>
    median !== null && (count ?? 0) >= rules.minOrders ? Math.max(0, Math.round(median)) : null;
  return enough(row.ownCount, row.ownMedian) ?? enough(row.alikeCount, row.alikeMedian);
}

export interface RecentDelivery {
  readonly game: string | null;
  readonly category: string;
  readonly seconds: number;
  readonly deliveredAt: string;
}

/**
 * Sayılan teslimler: ödenmiş ve teslim edilmiş dijital siparişler. İptal, iade, uyuşmazlık
 * (sonradan kapanmış olsa da) ve destek görevlisinin beklendiği aracılı devir satıcının hızını
 * göstermez.
 */
const DELIVERED = Prisma.sql`o."fulfillment" = 'DIGITAL' AND o."status" IN ('DELIVERED', 'COMPLETED')
  AND NOT o."mediated" AND o."paidAt" IS NOT NULL AND o."deliveredAt" IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM "Dispute" x WHERE x."orderId" = o."id")`;
const SECONDS = Prisma.sql`extract(epoch FROM o."deliveredAt" - o."paidAt")::float8`;

const cacheKey = (market: Market, target: DeliveryTarget) =>
  `delivery-stats:${market}:${target.id}:${target.delivery}`;

/**
 * Dijital ilanların teslim süresi (giydirme e2, ADR-0107): son `windowDays` günün gerçek
 * siparişlerinden, saklanmadan hesaplanır. Sonuç Redis'te `cacheMinutes` tutulur; Redis yoksa her
 * istekte hesaplanır. Süre süstür: hesaplanamazsa ilan ve arama yine açılır.
 */
@Injectable()
export class DeliveryStatsService {
  private readonly logger = new Logger(DeliveryStatsService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly redis: RedisService,
    private readonly catalog: CatalogService,
  ) {}

  async forListings(
    market: Market,
    targets: readonly DeliveryTarget[],
    now = new Date(),
  ): Promise<Map<string, DeliveryTime>> {
    if (targets.length === 0) return new Map();
    const cached = await this.safely(async () =>
      (await this.redis.ready()).mget(targets.map((target) => cacheKey(market, target))),
    );
    const medians = new Map<string, number | null>();
    targets.forEach((target, i) => {
      const value = cached?.[i];
      if (typeof value === 'string') medians.set(target.id, JSON.parse(value) as number | null);
    });
    const missing = targets.filter((target) => !medians.has(target.id));
    if (missing.length > 0) {
      const computed = await this.safely(() => this.compute(market, missing, now));
      for (const [id, value] of computed ?? []) medians.set(id, value);
    }
    return new Map(
      targets.map((target) => [
        target.id,
        {
          instant: target.delivery === 'INSTANT',
          medianSeconds: medians.get(target.id) ?? null,
        },
      ]),
    );
  }

  /**
   * Son teslimler: oyun, tür ve süre. Kişi, ilan ve sipariş kimliği dönmez. `minOrders` altında
   * liste boştur.
   */
  async recent(
    market: Market,
    locale: Locale,
    game?: string,
    now = new Date(),
  ): Promise<RecentDelivery[]> {
    const rules = getMarketConfig(market).digital.deliveryStats;
    const since = new Date(now.getTime() - rules.windowDays * DAY_MS);
    const rows = await this.databases.db(market).$queryRaw<
      { categoryId: string; game: string | null; seconds: number; deliveredAt: Date }[]
    >`
      SELECT l."categoryId", l."attributes"->>'game' AS "game", ${SECONDS} AS "seconds",
        o."deliveredAt"
      FROM "Order" o JOIN "Listing" l ON l."id" = o."listingId"
      WHERE ${DELIVERED} AND o."deliveredAt" >= ${since}
        ${game ? Prisma.sql`AND l."attributes"->>'game' = ${game}` : Prisma.empty}
      ORDER BY o."deliveredAt" DESC
      LIMIT ${Math.max(RECENT_DELIVERIES, rules.minOrders)}`;
    if (rows.length < rules.minOrders) return [];
    const [names, labels] = await Promise.all([
      this.catalog.categoryNames(
        market,
        locale,
        rows.map((row) => row.categoryId),
      ),
      this.catalog.optionLabels(
        market,
        locale,
        new Map([['game', rows.flatMap((row) => row.game ?? [])]]),
      ),
    ]);
    return rows.slice(0, RECENT_DELIVERIES).flatMap((row): RecentDelivery[] => {
      const category = names.get(row.categoryId);
      if (!category) return [];
      return [
        {
          game: row.game ? (labels.get('game')?.get(row.game) ?? null) : null,
          category,
          seconds: Math.max(0, Math.round(row.seconds)),
          deliveredAt: row.deliveredAt.toISOString(),
        },
      ];
    });
  }

  private async compute(market: Market, targets: readonly DeliveryTarget[], now: Date) {
    const rules = getMarketConfig(market).digital.deliveryStats;
    const since = new Date(now.getTime() - rules.windowDays * DAY_MS);
    const rows = await this.databases.db(market).$queryRaw<DeliveryStatsRow[]>`
      WITH wanted AS (
        SELECT * FROM unnest(
          ${targets.map((t) => t.id)}::uuid[],
          ${targets.map((t) => t.sellerId)}::uuid[],
          ${targets.map((t) => t.categoryId)}::uuid[],
          ${targets.map((t) => t.delivery)}::text[]
        ) AS w("id", "sellerId", "categoryId", "delivery")
      ),
      done AS (
        SELECT o."listingId", o."sellerId", l."categoryId", o."digitalDelivery"::text AS "delivery",
          ${SECONDS} AS "seconds"
        FROM "Order" o JOIN "Listing" l ON l."id" = o."listingId"
        WHERE o."sellerId" IN (SELECT "sellerId" FROM wanted) AND o."createdAt" >= ${since}
          AND ${DELIVERED}
      ),
      own AS (
        SELECT d."listingId", d."delivery", count(*)::int AS "count",
          percentile_cont(0.5) WITHIN GROUP (ORDER BY d."seconds") AS "median"
        FROM done d GROUP BY d."listingId", d."delivery"
      ),
      alike AS (
        SELECT d."sellerId", d."categoryId", d."delivery", count(*)::int AS "count",
          percentile_cont(0.5) WITHIN GROUP (ORDER BY d."seconds") AS "median"
        FROM done d GROUP BY d."sellerId", d."categoryId", d."delivery"
      )
      SELECT w."id"::text AS "id", own."count" AS "ownCount", own."median" AS "ownMedian",
        alike."count" AS "alikeCount", alike."median" AS "alikeMedian"
      FROM wanted w
      LEFT JOIN own ON own."listingId" = w."id" AND own."delivery" = w."delivery"
      LEFT JOIN alike ON alike."sellerId" = w."sellerId"
        AND alike."categoryId" = w."categoryId" AND alike."delivery" = w."delivery"`;
    const byId = new Map(rows.map((row) => [row.id, row]));
    const medians = new Map(
      targets.map((target) => [target.id, medianSeconds(byId.get(target.id), rules)]),
    );
    await this.safely(async () => {
      const pipeline = (await this.redis.ready()).pipeline();
      for (const target of targets) {
        pipeline.set(
          cacheKey(market, target),
          JSON.stringify(medians.get(target.id) ?? null),
          'EX',
          rules.cacheMinutes * 60,
        );
      }
      await pipeline.exec();
    });
    return medians;
  }

  private async safely<T>(work: () => Promise<T>): Promise<T | null> {
    try {
      return await work();
    } catch (error) {
      this.logger.warn(`Teslim süresi okunamadı: ${String(error)}`);
      return null;
    }
  }
}
