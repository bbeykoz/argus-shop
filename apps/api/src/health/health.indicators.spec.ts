import { HealthIndicatorService } from '@nestjs/terminus';
import { testEnv } from '../test-env.js';
import { DependencyIndicators } from './health.indicators.js';

function setup(options: { db?: () => Promise<void>; redis?: () => Promise<void> } = {}) {
  const prisma = { ping: vi.fn(options.db ?? (async () => undefined)) };
  const redis = { ping: vi.fn(options.redis ?? (async () => undefined)) };
  const indicators = new DependencyIndicators(
    new HealthIndicatorService(),
    prisma as never,
    redis as never,
    testEnv(),
  );
  return { indicators, prisma, redis };
}

describe('DependencyIndicators', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('veritabanı ve Redis ayaktaysa up', async () => {
    const { indicators } = setup();
    await expect(indicators.database('TR')).resolves.toEqual({ database_tr: { status: 'up' } });
    await expect(indicators.redisCheck()).resolves.toEqual({ redis: { status: 'up' } });
  });

  it('hata mesajıyla down döner', async () => {
    const { indicators } = setup({
      db: async () => {
        throw new Error('bağlantı reddedildi');
      },
      redis: async () => {
        throw 'string hata';
      },
    });
    await expect(indicators.database('BG')).resolves.toEqual({
      database_bg: { status: 'down', message: 'bağlantı reddedildi' },
    });
    await expect(indicators.redisCheck()).resolves.toEqual({
      redis: { status: 'down', message: 'bilinmeyen hata' },
    });
  });

  it('arama ve depolama için doğru sağlık uçlarını yoklar', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { indicators } = setup();
    await expect(indicators.search()).resolves.toEqual({ search: { status: 'up' } });
    await expect(indicators.storage()).resolves.toEqual({ storage: { status: 'up' } });
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      'http://localhost:9200/_cluster/health',
      'http://localhost:9000/health',
    ]);
  });

  it('HTTP hatasında down', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 500 })));
    const { indicators } = setup();
    await expect(indicators.search()).resolves.toEqual({
      search: { status: 'down', message: 'HTTP 500' },
    });
  });
});
