import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { DatabaseRouter } from '../infra/database-router.js';

const DAY_MS = 86_400_000;
/** Kaçırılan günlük çalışmalar için geriye bakış; aynı ilanın yeniden dizinlenmesi zararsız. */
const LOOKBACK_DAYS = 7;

/**
 * "Çok Satanlar" ve "Fiyatı Düşenler" raflarının günlük tazelemesi (giydirme d3, ADR-0101). Satış
 * adedi ve fiyat düşüşü arama belgesindedir; satış ya da fiyat değişince tetikleyici günceller.
 * Yalnızca zaman geçtiği için eskiyen belgeler (penceresi yeni dolan satış ve indirim) burada
 * yeniden kuyruğa konur.
 */
@Injectable()
export class StoreShelvesService {
  constructor(private readonly databases: DatabaseRouter) {}

  /** Kuyruğa konan ilan sayısı. */
  async refresh(market: Market, now = new Date()): Promise<number> {
    const { bestSellers, priceDrop } = getMarketConfig(market).stores;
    const window = (days: number) => {
      const end = now.getTime() - days * DAY_MS;
      return { from: new Date(end - LOOKBACK_DAYS * DAY_MS), to: new Date(end) };
    };
    const sales = window(bestSellers.windowDays);
    const drops = window(priceDrop.windowDays);
    return this.databases.db(market).$executeRaw`
      INSERT INTO "SearchOutbox" ("kind", "entityId")
      SELECT 'LISTING', l."id" FROM "Listing" l
      WHERE l."status" = 'ACTIVE' AND l."id" IN (
        SELECT "listingId" FROM "Order"
        WHERE "createdAt" > ${sales.from} AND "createdAt" <= ${sales.to}
        UNION
        SELECT "listingId" FROM "ListingPriceChange"
        WHERE "createdAt" > ${drops.from} AND "createdAt" <= ${drops.to}
      )`;
  }
}
