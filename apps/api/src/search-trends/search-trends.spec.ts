import { fakeRedisService } from '../../test/fake-redis.js';
import { compileRules } from '../moderation/scanner.js';
import { searchedSchema, SearchTrendsController } from './search-trends.controller.js';
import { SearchTrendsService } from './search-trends.service.js';
import { rankTrends, trendText } from './trend-rules.js';

const NOW = new Date('2027-01-10T10:00:00Z');
const YESTERDAY = new Date('2027-01-09T10:00:00Z');
const rules = compileRules([
  {
    id: 'r1',
    term: 'tabanca',
    locale: null,
    wholeWord: true,
    action: 'BLOCK',
    reason: 'WEAPONS',
  },
]);

function setup() {
  const redis = fakeRedisService();
  const service = new SearchTrendsService(
    redis.service as never,
    { ruleSet: async () => rules } as never,
  );
  /** `people` ayrı kişi arar. */
  const search = async (q: string, people: number, at = NOW) => {
    for (let i = 0; i < people; i += 1) await service.record('TR', 'tr', q, `10.0.0.${i}`, at);
  };
  return { service, search, redis: redis.client };
}

describe('trendText', () => {
  it('boşluğu ve büyük harfi sayfanın diliyle toplar', () => {
    expect(trendText('  KIŞLIK   Mont ', 'tr')).toEqual({
      text: 'kışlık mont',
      folded: 'KISLIK MONT',
    });
  });

  it('tek harf, yalnızca rakam, uzun cümle trend olmaz', () => {
    for (const q of ['a', '10000234', '!!!', 'a'.repeat(41), 'bir iki üç dört beş altı']) {
      expect(trendText(q, 'tr')).toBeNull();
    }
  });
});

describe('rankTrends', () => {
  const all = () => true;
  it('yazım farkları birleşir, en çok yazılan biçim gösterilir', () => {
    const day = { telefon: '2', телефон: '3', mont: '4' };
    expect(rankTrends([day], { minCount: 3, size: 5 }, all)).toEqual(['телефон', 'mont']);
  });

  it('yakın gün ağır basar; en az kişi ve sayı sınırı', () => {
    const days: Record<string, string>[] = [{ yeni: '3', az: '1' }, {}, { eski: '5' }];
    expect(rankTrends(days, { minCount: 3, size: 5 }, all)).toEqual(['yeni', 'eski']);
    expect(rankTrends(days, { minCount: 3, size: 1 }, all)).toEqual(['yeni']);
    expect(rankTrends(days, { minCount: 1, size: 5 }, (t) => t !== 'yeni')).toEqual(['eski', 'az']);
  });
});

describe('SearchTrendsService', () => {
  it('aynı kişi aynı gün bir kez sayılır; en az kişiye ulaşan gösterilir', async () => {
    const { service, search, redis } = setup();
    await search('Kışlık mont', 5);
    await search('KIŞLIK MONT', 5);
    await search('nadir arama', 2);
    expect(await redis.hgetall('search-trends:tr:count:2027-01-10')).toEqual({
      'kışlık mont': '5',
      'nadir arama': '2',
    });
    expect(await service.list('TR', NOW)).toEqual(['kışlık mont']);
    // Kişi adresi okunabilir bir anahtarda durmaz; sayaç pencereden sonra silinir.
    expect(redis.ttls.get('search-trends:tr:count:2027-01-10')).toBe(8 * 86_400);
    expect(await service.list('BG', NOW)).toEqual([]);
  });

  it('önceki günlerin aramaları da sayılır', async () => {
    const { service, search } = setup();
    await search('bisiklet', 3, YESTERDAY);
    await search('bisiklet', 3);
    expect(await service.list('TR', NOW)).toEqual(['bisiklet']);
  });

  it('iletişim bilgisi ve yasaklı kelime sayılmaz', async () => {
    const { search, redis } = setup();
    await search('tabanca', 6);
    await search('ara 0532 123 45 67', 6);
    expect(await redis.hgetall('search-trends:tr:count:2027-01-10')).toEqual({});
  });

  it('Redis yoksa arama bozulmaz', async () => {
    const service = new SearchTrendsService(
      { ready: async () => Promise.reject(new Error('kapalı')) } as never,
      { ruleSet: async () => rules } as never,
    );
    await expect(service.record('TR', 'tr', 'mont', 'x', NOW)).resolves.toBe(false);
    await expect(service.list('TR', NOW)).resolves.toEqual([]);
  });
});

describe('trend arama uçları', () => {
  it('marketin listesi ve ziyaretçinin araması', async () => {
    const s = { list: vi.fn(async () => ['mont']), record: vi.fn(async () => true) };
    const c = new SearchTrendsController(s as never);
    const ctx = { market: 'BG', locale: 'tr' } as never;
    await expect(c.list(ctx)).resolves.toEqual({ items: ['mont'] });
    const meta = { ip: '1.2.3.4', userAgent: undefined };
    await expect(c.searched(ctx, meta, { q: 'mont' })).resolves.toEqual({ counted: true });
    expect(s.record).toHaveBeenCalledWith('BG', 'tr', 'mont', '1.2.3.4');
    expect(searchedSchema.safeParse({ q: '' }).success).toBe(false);
  });
});
