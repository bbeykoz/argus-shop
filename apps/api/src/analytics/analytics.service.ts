import { getMarketConfig } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { addDays } from '../finance/finance-dashboard.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { localDate } from '../orders/deadlines.js';
import {
  ancestorAt,
  changeBp,
  dayStart,
  type DayRange,
  daysOf,
  previousRange,
  rateBp,
  resolveRange,
} from './analytics-rules.js';
import { AnalyticsTracker } from './analytics-tracker.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Kategoriye bağlı günlük ölçüler. */
const CATEGORY_METRICS = ['listings', 'views', 'conversations', 'orders', 'gmvMinor'] as const;
type CategoryMetric = (typeof CATEGORY_METRICS)[number];
type Counts = Record<CategoryMetric, number>;

export interface DayRow extends Counts {
  readonly day: string;
  readonly activeUsers: number | null;
  readonly newUsers: number;
}

export interface Totals extends Counts {
  /** Günlük aktif kullanıcı ortalaması (veri olan günler) */
  readonly activeUsersAvg: number | null;
  readonly activeUsersPeak: number | null;
  readonly newUsers: number;
}

interface CategoryRow {
  readonly id: string;
  readonly parentId: string | null;
  readonly path: string;
  readonly depth: number;
  readonly sortOrder: number;
  readonly key: string;
}

interface Input {
  readonly from?: unknown;
  readonly to?: unknown;
  readonly category?: unknown;
}

const empty = (): Counts => ({ listings: 0, views: 0, conversations: 0, orders: 0, gmvMinor: 0 });
const key = (day: string, categoryId: string) => `${day}|${categoryId}`;

/**
 * Analitik panosu (Faz 8k, ADR-0063). Market veritabanından ve Redis'ten hesaplanır:
 * - aktif kullanıcı: giriş yapmış tekil kullanıcı (bugün Redis'ten, geçmiş günler özet tablosundan)
 * - yeni kullanıcı: kayıt; yeni ilan: ilk yayın günü (`publishedAt`, yenilemede değişmez)
 * - görüntüleme: ilan sayfası bildirimleri; sohbet: ilan için açılan ilk yazışma
 * - sipariş ve GMV: çevrim içi ödenen siparişler ödeme gününde, kapıda ödeme teslim edilip
 *   tamamlandığı günde; ürün bedeli (kargo ve hizmet bedeli hariç), sonradan iade edilse de
 *   (brüt). Kapora siparişleri GMV'ye girmez (taşıt/emlak bedeli platformda ödenmez).
 * Kategori süzgecinde aktif ve yeni kullanıcı tüm marketindir.
 */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly catalog: CatalogService,
    private readonly tracker: AnalyticsTracker,
  ) {}

  async overview(market: Market, locale: Locale, input: Input, now = new Date()) {
    const config = getMarketConfig(market);
    if (!config.analytics.enabled) return { enabled: false as const };
    const { timeZone, currency } = config;
    const range = resolveRange(input, config.analytics, timeZone, now);
    const previous = previousRange(range);
    const today = localDate(now, timeZone);
    const span: DayRange = { from: previous.from, to: range.to };

    const categories = await this.databases.db(market).category.findMany({
      select: { id: true, parentId: true, path: true, depth: true, sortOrder: true, key: true },
    });
    const byId = new Map(categories.map((c) => [c.id, c]));
    const selected =
      typeof input.category === 'string' && UUID.test(input.category)
        ? (byId.get(input.category) ?? null)
        : null;
    const inScope = (categoryId: string) => {
      if (!selected) return true;
      return byId.get(categoryId)?.path.startsWith(selected.path) ?? false;
    };

    const [byDayCategory, activeRows, newUsers] = await Promise.all([
      this.categoryCounts(market, span, timeZone, today),
      this.active(market, span, today),
      this.newUsers(market, span, timeZone),
    ]);

    // Günlük seri ve kategori kırılımı (seçili kategorinin çocukları; seçim yoksa kökler).
    const groupDepth = selected ? selected.depth + 1 : 0;
    const groups = new Map<string, Counts>();
    const daily = new Map<string, Counts>();
    for (const [k, counts] of byDayCategory) {
      const [day, categoryId] = k.split('|') as [string, string];
      if (!inScope(categoryId)) continue;
      const row = byId.get(categoryId);
      const dayCounts = daily.get(day) ?? empty();
      for (const metric of CATEGORY_METRICS) dayCounts[metric] += counts[metric];
      daily.set(day, dayCounts);
      if (day < range.from || !row) continue;
      const group = ancestorAt(row.path, groupDepth);
      if (!group) continue;
      const groupCounts = groups.get(group) ?? empty();
      for (const metric of CATEGORY_METRICS) groupCounts[metric] += counts[metric];
      groups.set(group, groupCounts);
    }

    const series = (days: string[]): DayRow[] =>
      days.map((day) => ({
        day,
        ...(daily.get(day) ?? empty()),
        activeUsers: activeRows.get(day) ?? null,
        newUsers: newUsers.get(day) ?? 0,
      }));
    const current = series(daysOf(range));
    const before = series(daysOf(previous));
    const totals = summarize(current);
    const previousTotals = summarize(before);

    const children = categories
      .filter((c) => (selected ? c.parentId === selected.id : c.parentId === null))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.key.localeCompare(b.key));
    const pathIds = selected ? selected.path.split('/').filter(Boolean) : [];
    const names = await this.catalog.categoryNames(market, locale, [
      ...children.map((c) => c.id),
      ...pathIds,
    ]);
    const nameOf = (row: Pick<CategoryRow, 'id' | 'key'>) => names.get(row.id) ?? row.key;

    return {
      enabled: true as const,
      currency,
      timeZone,
      range,
      previous,
      category: selected ? { id: selected.id, name: nameOf(selected) } : null,
      path: pathIds
        .map((id) => byId.get(id))
        .filter((c): c is CategoryRow => c !== undefined)
        .map((c) => ({ id: c.id, name: nameOf(c) })),
      totals,
      previousTotals,
      change: {
        activeUsersAvg: changeBp(totals.activeUsersAvg ?? 0, previousTotals.activeUsersAvg ?? 0),
        newUsers: changeBp(totals.newUsers, previousTotals.newUsers),
        listings: changeBp(totals.listings, previousTotals.listings),
        views: changeBp(totals.views, previousTotals.views),
        conversations: changeBp(totals.conversations, previousTotals.conversations),
        orders: changeBp(totals.orders, previousTotals.orders),
        gmvMinor: changeBp(totals.gmvMinor, previousTotals.gmvMinor),
      },
      monthlyUsers: await this.monthlyUsers(market, range.to, today),
      funnel: {
        views: totals.views,
        conversations: totals.conversations,
        orders: totals.orders,
        viewToConversationBp: rateBp(totals.conversations, totals.views),
        conversationToOrderBp: rateBp(totals.orders, totals.conversations),
        viewToOrderBp: rateBp(totals.orders, totals.views),
      },
      daily: current,
      categories: children
        .map((c) => ({
          id: c.id,
          name: nameOf(c),
          hasChildren: categories.some((child) => child.parentId === c.id),
          ...(groups.get(c.id) ?? empty()),
        }))
        .sort((a, b) => b.gmvMinor - a.gmvMinor || b.listings - a.listings),
    };
  }

  /** Gün ve (yaprak) kategori bazında sayılar; bugünün görüntülemesi Redis'ten. */
  private async categoryCounts(market: Market, span: DayRange, timeZone: string, today: string) {
    const db = this.databases.db(market);
    const from = dayStart(span.from, timeZone);
    const to = dayStart(addDays(span.to, 1), timeZone);
    const local = (column: Prisma.Sql) =>
      Prisma.sql`to_char((${column} AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone}, 'YYYY-MM-DD')`;

    type Row = { day: string; categoryId: string; n: bigint; amount: bigint | null };
    const [listings, conversations, orders, views] = await Promise.all([
      db.$queryRaw<Row[]>(Prisma.sql`
        SELECT ${local(Prisma.sql`l."publishedAt"`)} AS day, l."categoryId"::text AS "categoryId",
               COUNT(*) AS n, NULL::bigint AS amount
        FROM "Listing" l
        WHERE l."publishedAt" >= ${from} AND l."publishedAt" < ${to}
        GROUP BY 1, 2`),
      db.$queryRaw<Row[]>(Prisma.sql`
        SELECT ${local(Prisma.sql`c."createdAt"`)} AS day, l."categoryId"::text AS "categoryId",
               COUNT(*) AS n, NULL::bigint AS amount
        FROM "Conversation" c JOIN "Listing" l ON l.id = c."listingId"
        WHERE c."createdAt" >= ${from} AND c."createdAt" < ${to}
        GROUP BY 1, 2`),
      db.$queryRaw<Row[]>(Prisma.sql`
        SELECT day, "categoryId", COUNT(*) AS n, SUM("itemMinor") AS amount FROM (
          SELECT ${local(Prisma.sql`o."paidAt"`)} AS day, l."categoryId"::text AS "categoryId", o."itemMinor"
          FROM "Order" o JOIN "Listing" l ON l.id = o."listingId"
          WHERE o."paidAt" >= ${from} AND o."paidAt" < ${to}
            AND o."fulfillment"::text NOT IN ('CASH_ON_DELIVERY', 'DEPOSIT')
          UNION ALL
          SELECT ${local(Prisma.sql`o."completedAt"`)}, l."categoryId"::text, o."itemMinor"
          FROM "Order" o JOIN "Listing" l ON l.id = o."listingId"
          WHERE o."fulfillment" = 'CASH_ON_DELIVERY' AND o."status" = 'COMPLETED'
            AND o."completedAt" >= ${from} AND o."completedAt" < ${to}
        ) paid
        GROUP BY 1, 2`),
      db.analyticsViewDay.findMany({
        where: {
          day: { gte: new Date(`${span.from}T00:00:00Z`), lte: new Date(`${span.to}T00:00:00Z`) },
        },
        select: { day: true, categoryId: true, views: true },
      }),
    ]);

    const result = new Map<string, Counts>();
    const add = (day: string, categoryId: string, metric: CategoryMetric, value: number) => {
      const counts = result.get(key(day, categoryId)) ?? empty();
      counts[metric] += value;
      result.set(key(day, categoryId), counts);
    };
    for (const r of listings) add(r.day, r.categoryId, 'listings', Number(r.n));
    for (const r of conversations) add(r.day, r.categoryId, 'conversations', Number(r.n));
    for (const r of orders) {
      add(r.day, r.categoryId, 'orders', Number(r.n));
      add(r.day, r.categoryId, 'gmvMinor', Number(r.amount ?? 0n));
    }
    // Bugün özet tablosu en çok bir saat geride: canlı sayı Redis'ten. Özet işiyle aynı kural:
    // kayıtlı değerle büyüğü (Redis gün ortasında boşaldıysa tablodaki değer korunur).
    const live =
      today >= span.from && today <= span.to ? await this.tracker.views(market, today) : null;
    const todays = new Map(live ?? []);
    for (const r of views) {
      const day = r.day.toISOString().slice(0, 10);
      if (day === today) todays.set(r.categoryId, Math.max(todays.get(r.categoryId) ?? 0, r.views));
      else add(day, r.categoryId, 'views', r.views);
    }
    for (const [categoryId, n] of todays) add(today, categoryId, 'views', n);
    return result;
  }

  /** Günlük aktif kullanıcı; bugün Redis'teki ile tablodakinin büyüğü. */
  private async active(market: Market, span: DayRange, today: string) {
    const rows = await this.databases.db(market).analyticsActiveDay.findMany({
      where: {
        day: { gte: new Date(`${span.from}T00:00:00Z`), lte: new Date(`${span.to}T00:00:00Z`) },
      },
      select: { day: true, users: true },
    });
    const result = new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), r.users]));
    if (today >= span.from && today <= span.to) {
      const live = await this.tracker.active(market, today);
      if (live) result.set(today, Math.max(live.users, result.get(today) ?? 0));
    }
    return result;
  }

  private async newUsers(market: Market, span: DayRange, timeZone: string) {
    const rows = await this.databases.db(market).$queryRaw<{ day: string; n: bigint }[]>(Prisma.sql`
      SELECT to_char(("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE ${timeZone}, 'YYYY-MM-DD') AS day,
             COUNT(*) AS n
      FROM "User"
      WHERE "createdAt" >= ${dayStart(span.from, timeZone)}
        AND "createdAt" < ${dayStart(addDays(span.to, 1), timeZone)}
      GROUP BY 1`);
    return new Map(rows.map((r) => [r.day, Number(r.n)]));
  }

  /** Dönemin son gününde son 30 günün tekil aktif kullanıcısı. */
  private async monthlyUsers(market: Market, day: string, today: string): Promise<number | null> {
    const [live, row] = await Promise.all([
      day === today ? this.tracker.active(market, today) : null,
      this.databases.db(market).analyticsActiveDay.findUnique({
        where: { day: new Date(`${day}T00:00:00Z`) },
        select: { monthlyUsers: true },
      }),
    ]);
    if (!live && !row) return null;
    return Math.max(live?.monthlyUsers ?? 0, row?.monthlyUsers ?? 0);
  }
}

/** Dönem toplamları. Aktif kullanıcı ortalaması yalnızca verisi olan günlerden. */
export function summarize(rows: readonly DayRow[]): Totals {
  const totals = empty();
  let newUsers = 0;
  const active: number[] = [];
  for (const row of rows) {
    for (const metric of CATEGORY_METRICS) totals[metric] += row[metric];
    newUsers += row.newUsers;
    if (row.activeUsers !== null) active.push(row.activeUsers);
  }
  return {
    ...totals,
    newUsers,
    activeUsersAvg: active.length
      ? Math.round(active.reduce((a, b) => a + b, 0) / active.length)
      : null,
    activeUsersPeak: active.length ? Math.max(...active) : null,
  };
}
