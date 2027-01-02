import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import type { Redis } from 'ioredis';
import { localDate } from '../orders/deadlines.js';
import { trendDays, trendKey } from '../search-trends/trend-rules.js';

/** Uydurma trend aramalar; gerçek ziyaretçi verisi değildir. Hepsi örnek ilanlarda sonuç verir. */
export const DEMO_TRENDS: Readonly<Record<Market, readonly string[]>> = {
  TR: [
    'mont',
    'apple cep telefonu',
    'dizel otomatik suv',
    'kiralık daire kadıköy',
    'oyun konsolu',
    'spor ayakkabı',
    'valorant hesap',
    'kamp çadırı',
  ],
  BG: [
    'яке',
    'телефон apple',
    'дизел автоматик',
    'апартамент софия',
    'golf',
    'маратонки',
    'велосипед',
    'кафемашина',
  ],
};

/** Günlük sayaçları örnek değerlerle yazar; var olan gerçek sayılara dokunmaz (`hset` aynı alan). */
export async function writeDemoTrends(
  redis: Pick<Redis, 'hset' | 'expire'>,
  market: Market,
  now: Date,
): Promise<number> {
  const { timeZone, trendingSearches } = getMarketConfig(market);
  const words = DEMO_TRENDS[market];
  for (const day of trendDays(localDate(now, timeZone), trendingSearches.windowDays)) {
    const key = trendKey(market, day);
    await redis.hset(
      key,
      Object.fromEntries(
        words.map((word, i) => [word, String(trendingSearches.minCount + words.length - i)]),
      ),
    );
    await redis.expire(key, (trendingSearches.windowDays + 1) * 86_400);
  }
  return words.length;
}
