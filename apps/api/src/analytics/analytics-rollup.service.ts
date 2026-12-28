import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { addDays } from '../finance/finance-dashboard.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { localDate } from '../orders/deadlines.js';
import { listingViewRetention } from './analytics-rules.js';
import { AnalyticsTracker } from './analytics-tracker.service.js';

const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

/**
 * Saatlik özet (ADR-0063): Redis'teki dünkü ve bugünkü sayılar veritabanına yazılır; tekrar
 * çalıştırılabilir. Sayılar gün içinde yalnızca artar: yazılan değer, kayıtlı olanla büyüğüdür.
 * Redis gün ortasında boşalırsa sayı sıfırdan başlar ve kayıtlı değer korunur. Redis yoksa o gün
 * atlanır. Saklama süresini aşan satırlar silinir.
 */
@Injectable()
export class AnalyticsRollupService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly tracker: AnalyticsTracker,
  ) {}

  async rollup(market: Market, now = new Date()) {
    const config = getMarketConfig(market);
    if (!config.analytics.enabled) return { days: 0, views: 0, removed: 0 };
    const db = this.databases.db(market);
    const today = localDate(now, config.timeZone);
    let days = 0;
    let views = 0;
    for (const day of [addDays(today, -1), today]) {
      const active = await this.tracker.active(market, day);
      if (active) {
        await db.$executeRaw(Prisma.sql`
          INSERT INTO "AnalyticsActiveDay" ("day", "users", "monthlyUsers", "updatedAt")
          VALUES (${asDate(day)}::date, ${active.users}, ${active.monthlyUsers}, now())
          ON CONFLICT ("day") DO UPDATE SET
            "users" = GREATEST("AnalyticsActiveDay"."users", EXCLUDED."users"),
            "monthlyUsers" = GREATEST("AnalyticsActiveDay"."monthlyUsers", EXCLUDED."monthlyUsers"),
            "updatedAt" = now()`);
        days += 1;
      }
      const counts = await this.tracker.views(market, day);
      if (counts && counts.size > 0) {
        const rows = [...counts].map(
          ([categoryId, value]) =>
            Prisma.sql`(${asDate(day)}::date, ${categoryId}::uuid, ${value}, now())`,
        );
        await db.$executeRaw(Prisma.sql`
          INSERT INTO "AnalyticsViewDay" ("day", "categoryId", "views", "updatedAt")
          VALUES ${Prisma.join(rows)}
          ON CONFLICT ("day", "categoryId") DO UPDATE SET
            "views" = GREATEST("AnalyticsViewDay"."views", EXCLUDED."views"),
            "updatedAt" = now()`);
        views += rows.length;
      }
      const listings = await this.tracker.listingViews(market, day);
      if (listings && listings.size > 0) {
        // Arada silinmiş ilanın sayısı atlanır (birleştirme yalnızca var olan ilanı bırakır).
        await db.$executeRaw(Prisma.sql`
          INSERT INTO "ListingViewDay" ("listingId", "day", "views")
          SELECT l.id, ${asDate(day)}::date, v.views
          FROM unnest(${[...listings.keys()]}::uuid[], ${[...listings.values()]}::int[]) AS v(id, views)
          JOIN "Listing" l ON l.id = v.id
          ON CONFLICT ("listingId", "day") DO UPDATE SET
            "views" = GREATEST("ListingViewDay"."views", EXCLUDED."views")`);
      }
    }
    const cutoff = asDate(addDays(today, -config.analytics.retentionDays));
    const listingCutoff = asDate(addDays(today, -listingViewRetention(config.analytics)));
    const [a, v, l] = await Promise.all([
      db.analyticsActiveDay.deleteMany({ where: { day: { lt: cutoff } } }),
      db.analyticsViewDay.deleteMany({ where: { day: { lt: cutoff } } }),
      db.listingViewDay.deleteMany({ where: { day: { lt: listingCutoff } } }),
    ]);
    return { days, views, removed: a.count + v.count + l.count };
  }
}
