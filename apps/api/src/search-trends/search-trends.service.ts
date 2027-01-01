import { getMarketConfig } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from '../infra/redis.service.js';
import { ModerationRulesService } from '../moderation/moderation-rules.service.js';
import { scanFields } from '../moderation/scanner.js';
import { localDate } from '../orders/deadlines.js';
import { rankTrends, trendDays, trendKey, trendSeenKey, trendText } from './trend-rules.js';

const DAY_SECONDS = 86_400;

/**
 * Trend aramalar (ADR-0146): sonuç veren metin aramaları gün gün, kişi bilgisi olmadan sayılır.
 * Redis yoksa sayım ve liste atlanır; arama etkilenmez.
 */
@Injectable()
export class SearchTrendsService {
  private readonly logger = new Logger(SearchTrendsService.name);

  constructor(
    private readonly redis: RedisService,
    private readonly rules: ModerationRulesService,
  ) {}

  /** Aramayı sayar; aynı ziyaretçi aynı gün bir kez. Sayıldıysa `true`. */
  async record(
    market: Market,
    locale: Locale,
    query: string,
    visitor: string,
    now = new Date(),
  ): Promise<boolean> {
    const config = getMarketConfig(market);
    const { enabled, windowDays } = config.trendingSearches;
    const entry = enabled ? trendText(query, locale) : null;
    if (!entry || !(await this.allowed(market, entry.text, locale))) return false;
    try {
      const client = await this.redis.ready();
      const day = localDate(now, config.timeZone);
      const seen = trendSeenKey(market, day, entry.folded);
      const fresh = await client.pfadd(seen, `${visitor}|${entry.folded}`);
      await client.expire(seen, 2 * DAY_SECONDS);
      if (!fresh) return false;
      const key = trendKey(market, day);
      await client.hincrby(key, entry.text, 1);
      await client.expire(key, (windowDays + 1) * DAY_SECONDS);
      return true;
    } catch (error) {
      this.logger.warn(`Arama sayımı atlandı (Redis): ${String(error)}`);
      return false;
    }
  }

  /** Marketin trend aramaları, çok arananı önce. */
  async list(market: Market, now = new Date()): Promise<string[]> {
    const config = getMarketConfig(market);
    const { enabled, windowDays, minCount, size } = config.trendingSearches;
    if (!enabled) return [];
    try {
      const client = await this.redis.ready();
      const days = await Promise.all(
        trendDays(localDate(now, config.timeZone), windowDays).map((day) =>
          client.hgetall(trendKey(market, day)),
        ),
      );
      const rules = await this.rules.ruleSet(market);
      // Kural sonradan eklenmiş olabilir: gösterirken yeniden bakılır.
      return rankTrends(days, { minCount, size }, (text) =>
        clean(text, config.defaultLocale, rules),
      );
    } catch (error) {
      this.logger.warn(`Trend aramalar okunamadı: ${String(error)}`);
      return [];
    }
  }

  private async allowed(market: Market, text: string, locale: Locale): Promise<boolean> {
    return clean(text, locale, await this.rules.ruleSet(market));
  }
}

/** İletişim bilgisi ya da yasaklı/şüpheli kelime içeren arama ne sayılır ne gösterilir. */
function clean(
  text: string,
  locale: Locale,
  rules: Awaited<ReturnType<ModerationRulesService['ruleSet']>>,
): boolean {
  const scan = scanFields([{ field: 'q', text }], locale, rules);
  return scan.contacts.length === 0 && scan.terms.length === 0;
}
