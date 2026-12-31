import { FakeRedis } from '../../test/fake-redis.js';
import { storeStats, StoreStatsService, type StoreStatsRow } from './store-stats.service.js';

const RULES = { windowDays: 90, minOrders: 5 };
const ROW: StoreStatsRow = {
  totalSales: 40,
  completed: 12,
  failed: 1,
  digitalCount: 6,
  digitalSeconds: 270,
  physicalCount: 4,
  physicalSeconds: 36_000,
};

describe('storeStats', () => {
  it('oran ve süreler en az 5 siparişle; süre dakika, en az 1', () => {
    expect(storeStats(ROW, RULES)).toEqual({
      windowDays: 90,
      totalSales: 40,
      completedSales: 12,
      successRate: 0.923,
      digitalDeliveryMinutes: 5,
      shippingMinutes: null,
    });
    expect(storeStats({ ...ROW, digitalSeconds: 3, physicalCount: 5 }, RULES)).toMatchObject({
      digitalDeliveryMinutes: 1,
      shippingMinutes: 600,
    });
  });

  it('yeterli kapanmış sipariş yoksa oran yok; satış sayısı yine gösterilir', () => {
    expect(storeStats({ ...ROW, completed: 3, failed: 1 }, RULES)).toMatchObject({
      completedSales: 3,
      successRate: null,
    });
    expect(
      storeStats(
        {
          totalSales: 0,
          completed: 0,
          failed: 0,
          digitalCount: 0,
          digitalSeconds: null,
          physicalCount: 0,
          physicalSeconds: null,
        },
        RULES,
      ),
    ).toEqual({
      windowDays: 90,
      totalSales: 0,
      completedSales: 0,
      successRate: null,
      digitalDeliveryMinutes: null,
      shippingMinutes: null,
    });
  });
});

describe('StoreStatsService', () => {
  function setup(redisDown = false) {
    const fake = new FakeRedis();
    const redis = {
      ready: vi.fn(async () => {
        if (redisDown) throw new Error('redis down');
        return fake;
      }),
    };
    const $queryRaw = vi.fn(async () => [ROW]);
    const databases = { db: vi.fn(() => ({ $queryRaw })) };
    const service = new StoreStatsService(databases as never, redis as never);
    return { service, fake, $queryRaw, databases };
  }

  it('sonuç 15 dk önbellekte; ikinci istek sorgu çalıştırmaz', async () => {
    const { service, fake, $queryRaw, databases } = setup();
    const first = await service.forSeller('TR', 'seller-1');
    expect(first.successRate).toBe(0.923);
    expect(databases.db).toHaveBeenCalledWith('TR');
    expect(fake.ttls.get('store-stats:2:TR:seller-1')).toBe(15 * 60);
    expect(await service.forSeller('TR', 'seller-1')).toEqual(first);
    expect($queryRaw).toHaveBeenCalledTimes(1);
  });

  it('Redis yoksa her istekte hesaplanır', async () => {
    const { service, $queryRaw } = setup(true);
    await service.forSeller('BG', 'seller-1');
    await service.forSeller('BG', 'seller-1');
    expect($queryRaw).toHaveBeenCalledTimes(2);
  });
});
