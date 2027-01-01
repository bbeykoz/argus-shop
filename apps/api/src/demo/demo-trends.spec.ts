import { FakeRedis } from '../../test/fake-redis.js';
import { compileRules } from '../moderation/scanner.js';
import { SearchTrendsService } from '../search-trends/search-trends.service.js';
import { DEMO_TRENDS, writeDemoTrends } from './demo-trends.js';

const NOW = new Date('2027-01-10T10:00:00Z');

describe('writeDemoTrends', () => {
  it.each(['TR', 'BG'] as const)('%s: örnek aramalar yazıldığı sırayla listelenir', async (m) => {
    const redis = new FakeRedis();
    expect(await writeDemoTrends(redis as never, m, NOW)).toBe(8);
    const service = new SearchTrendsService(
      { ready: async () => redis } as never,
      { ruleSet: async () => compileRules([]) } as never,
    );
    expect(await service.list(m, NOW)).toEqual(DEMO_TRENDS[m]);
  });
});
