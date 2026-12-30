import { getMarketConfig } from '@argus/config';
import type { ListingStatus } from '@argus/types';
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { Prisma } from '../generated/prisma/client.js';
import { addDays } from '../finance/finance-dashboard.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { listingCovers } from '../listings/listing-covers.js';
import { localDate } from '../orders/deadlines.js';
import { StorageService } from '../storage/storage.service.js';
import { changeBp, dayStart, daysOf, previousRange, resolveRange } from './analytics-rules.js';
import { listingTip } from './listing-tip.js';

export const SELLER_METRICS = [
  'views',
  'favorites',
  'conversations',
  'orders',
  'netMinor',
] as const;
export type SellerMetric = (typeof SELLER_METRICS)[number];
type Counts = Record<SellerMetric, number>;

/** Seçilebilen dönemler (gün, bugün dahil). */
export const SUMMARY_DAYS = [7, 30, 90] as const;
/** Tabloda en çok ilan: çok görülenler önce. */
export const SUMMARY_LISTINGS = 20;
/** Satışta olan ilanlar, dönemde hiç görülmese de tabloya girer. */
const LISTED: readonly ListingStatus[] = ['ACTIVE', 'RESERVED'];

const empty = (): Counts => ({ views: 0, favorites: 0, conversations: 0, orders: 0, netMinor: 0 });
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

/** Sorgudaki gün sayısı; listede yoksa varsayılan dönem. */
export function summaryDays(value: unknown, fallback: number): number {
  const days = Number(value);
  return (SUMMARY_DAYS as readonly number[]).includes(days) ? days : fallback;
}

interface CountRow {
  readonly views: bigint;
  readonly favorites: bigint;
  readonly conversations: bigint;
  readonly orders: bigint;
  readonly netMinor: bigint;
}
interface ListingRow extends CountRow {
  readonly id: string;
  readonly title: string;
  readonly status: ListingStatus;
  readonly priceMinor: bigint | null;
  readonly currency: string;
  readonly photos: bigint;
}

const countsOf = (row: CountRow): Counts => ({
  views: Number(row.views),
  favorites: Number(row.favorites),
  conversations: Number(row.conversations),
  orders: Number(row.orders),
  netMinor: Number(row.netMinor),
});

/** İki kaynağın ortak toplama sütunları. */
const SUMS = Prisma.sql`
  COALESCE(SUM(e.n) FILTER (WHERE e.kind = 'views'), 0)::bigint AS "views",
  COALESCE(SUM(e.n) FILTER (WHERE e.kind = 'favorites'), 0)::bigint AS "favorites",
  COALESCE(SUM(e.n) FILTER (WHERE e.kind = 'conversations'), 0)::bigint AS "conversations",
  COALESCE(SUM(e.n) FILTER (WHERE e.kind = 'orders'), 0)::bigint AS "orders",
  COALESCE(SUM(e.amount), 0)::bigint AS "netMinor"`;

/**
 * Satıcının özeti (ADR-0125): kendi ilanlarının görüntülenmesi, favoriye eklenmesi, gelen mesajlar
 * ve satışlar; gün gün, önceki eşit dönemle karşılaştırmalı ve ilan ilan. Kimin baktığı ya da
 * favoriye eklediği verilmez, yalnızca sayı. Görüntüleme saatlik özetten gelir.
 */
@Injectable()
export class SellerSummaryService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly storage: StorageService,
  ) {}

  async summary(auth: AuthUser, days: unknown, now = new Date()) {
    const { analytics, timeZone, currency } = getMarketConfig(auth.market);
    if (!analytics.enabled) return { enabled: false as const };
    const today = localDate(now, timeZone);
    const length = summaryDays(days, analytics.defaultRangeDays);
    const range = resolveRange(
      { from: addDays(today, -(length - 1)), to: today },
      analytics,
      timeZone,
      now,
    );
    const previous = previousRange(range);
    const db = this.databases.db(auth.market);
    const events = this.events(auth.userId, previous.from, range.to, timeZone);
    const [daily, listings] = await Promise.all([
      db.$queryRaw<(CountRow & { day: string })[]>(Prisma.sql`
        WITH e AS (${events})
        SELECT e.day, ${SUMS} FROM e GROUP BY 1`),
      db.$queryRaw<ListingRow[]>(Prisma.sql`
        WITH e AS (${events}),
        totals AS (
          SELECT e."listingId", ${SUMS} FROM e WHERE e.day >= ${range.from} GROUP BY 1
        )
        SELECT l.id::text AS id, l.title, l.status::text AS status, l."priceMinor", l.currency,
               (SELECT COUNT(*) FROM "ListingPhoto" p
                 WHERE p."listingId" = l.id AND p.status = 'READY') AS photos,
               COALESCE(t."views", 0) AS "views", COALESCE(t."favorites", 0) AS "favorites",
               COALESCE(t."conversations", 0) AS "conversations",
               COALESCE(t."orders", 0) AS "orders", COALESCE(t."netMinor", 0) AS "netMinor"
        FROM "Listing" l LEFT JOIN totals t ON t."listingId" = l.id
        WHERE l."sellerId" = ${auth.userId}::uuid
          AND (t."listingId" IS NOT NULL OR l.status::text = ANY(${[...LISTED]}::text[]))
        ORDER BY 7 DESC, 9 DESC, 8 DESC, l."publishedAt" DESC NULLS LAST, l.id
        LIMIT ${SUMMARY_LISTINGS}`),
    ]);

    const byDay = new Map(daily.map((row) => [row.day, countsOf(row)]));
    const totalOf = (list: readonly string[]) =>
      list.reduce((sum, day) => {
        const counts = byDay.get(day);
        if (counts) for (const metric of SELLER_METRICS) sum[metric] += counts[metric];
        return sum;
      }, empty());
    const totals = totalOf(daysOf(range));
    const before = totalOf(daysOf(previous));
    const covers = await listingCovers(
      db,
      this.storage,
      listings.map((row) => row.id),
    );
    return {
      enabled: true as const,
      days: length,
      currency,
      range,
      totals,
      change: Object.fromEntries(
        SELLER_METRICS.map((metric) => [metric, changeBp(totals[metric], before[metric])]),
      ) as Record<SellerMetric, number | null>,
      daily: daysOf(range).map((day) => ({ day, ...(byDay.get(day) ?? empty()) })),
      listings: listings.map((row) => {
        const counts = countsOf(row);
        return {
          id: row.id,
          title: row.title,
          status: row.status,
          price:
            row.priceMinor === null
              ? null
              : { amountMinor: Number(row.priceMinor), currency: row.currency },
          cover: covers.get(row.id) ?? null,
          ...counts,
          tip: listingTip({ ...counts, status: row.status, photos: Number(row.photos) }),
        };
      }),
    };
  }

  /**
   * Satıcının olayları: tür, yerel gün, ilan, adet, tutar. Kapıda ödeme teslimde tahsil edilince
   * satış sayılır; iptal ve iade edilen sipariş ile kapora satış değildir.
   */
  private events(sellerId: string, from: string, to: string, timeZone: string) {
    const start = dayStart(from, timeZone);
    const end = dayStart(addDays(to, 1), timeZone);
    const local = (column: Prisma.Sql) =>
      Prisma.sql`to_char((${column} AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone}, 'YYYY-MM-DD')`;
    return Prisma.sql`
      SELECT 'views' AS kind, to_char(v.day, 'YYYY-MM-DD') AS day, v."listingId",
             v.views::bigint AS n, 0::bigint AS amount
      FROM "ListingViewDay" v JOIN "Listing" l ON l.id = v."listingId"
      WHERE l."sellerId" = ${sellerId}::uuid
        AND v.day >= ${asDate(from)}::date AND v.day <= ${asDate(to)}::date
      UNION ALL
      SELECT 'favorites', ${local(Prisma.sql`f."createdAt"`)}, f."listingId", 1, 0
      FROM "Favorite" f JOIN "Listing" l ON l.id = f."listingId"
      WHERE l."sellerId" = ${sellerId}::uuid
        AND f."createdAt" >= ${start} AND f."createdAt" < ${end}
      UNION ALL
      SELECT 'conversations', ${local(Prisma.sql`c."createdAt"`)}, c."listingId", 1, 0
      FROM "Conversation" c
      WHERE c."sellerId" = ${sellerId}::uuid
        AND c."createdAt" >= ${start} AND c."createdAt" < ${end}
      UNION ALL
      SELECT 'orders', ${local(Prisma.sql`s.at`)}, s."listingId", 1, s."sellerNetMinor"
      FROM (
        SELECT o."listingId", o."sellerNetMinor",
               CASE WHEN o."fulfillment" = 'CASH_ON_DELIVERY' THEN o."completedAt"
                    ELSE o."paidAt" END AS at
        FROM "Order" o
        WHERE o."sellerId" = ${sellerId}::uuid
          AND o."fulfillment" <> 'DEPOSIT' AND o."status" NOT IN ('CANCELLED', 'REFUNDED')
      ) s
      WHERE s.at >= ${start} AND s.at < ${end}`;
  }
}
