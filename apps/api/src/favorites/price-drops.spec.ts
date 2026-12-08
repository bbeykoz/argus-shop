import { testEnv } from '../test-env.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { PriceDropQueue } from './price-drops.queue.js';
import { PriceDropService, type PriceDropRow } from './price-drops.service.js';

const LISTING = '0193a5b2-7c1e-7f00-8a00-000000000001';

function setup(rows: PriceDropRow[]) {
  const db = {
    $queryRaw: vi.fn(async () => rows),
    $transaction: vi.fn(async (ops: unknown[]) => ops),
    favorite: { update: vi.fn((args: unknown) => args) },
    user: {
      findMany: vi.fn(async () => [
        { id: 'u1', locale: 'bg' },
        { id: 'u2', locale: 'en' },
      ]),
    },
  };
  const notifications = { notifySafely: vi.fn(async () => undefined) };
  const service = new PriceDropService(
    testEnv(),
    { db: () => db } as unknown as DatabaseRouter,
    notifications as unknown as NotificationsService,
  );
  return { db, notifications, service };
}

const drop = (userId: string, favoriteId: string, title: string): PriceDropRow => ({
  favoriteId,
  userId,
  listingId: LISTING,
  title,
  currency: 'EUR',
  was: 25_000n,
  now: 20_000n,
});

describe('PriceDropService', () => {
  it('kullanıcı başına tek bildirim; bildirilen fiyat önce kaydedilir', async () => {
    const { db, notifications, service } = setup([
      drop('u1', 'f1', 'Колело'),
      drop('u1', 'f2', 'Каска'),
      drop('u2', 'f3', 'Helmet'),
    ]);
    expect(await service.digest('BG')).toBe(2);
    expect(db.favorite.update).toHaveBeenCalledWith({
      where: { id: 'f1' },
      data: { notifiedPriceMinor: 20_000n },
    });
    expect(db.$transaction).toHaveBeenCalledTimes(2);
    type Call = [
      { market: string; userId: string },
      { type: string; data: { count: number; items: { text: string; url: string }[] } },
    ];
    const [first, second] = notifications.notifySafely.mock.calls as unknown as Call[];
    expect(first![0]).toEqual({ market: 'BG', userId: 'u1' });
    expect(first![1].type).toBe('priceDrop');
    expect(first![1].data.count).toBe(2);
    expect(first![1].data.items[0]!.text).toMatch(/Колело: 250,00\s€ → 200,00\s€/);
    expect(first![1].data.items[0]!.url).toContain(`/bg/obyava/kolelo-${LISTING}`);
    expect(second![1].data.items[0]!.text).toMatch(/^Helmet: €250\.00 → €200\.00$/);
  });

  it('düşüş yoksa kullanıcı sorgusu yapılmaz', async () => {
    const { db, notifications, service } = setup([]);
    expect(await service.digest('TR')).toBe(0);
    expect(db.user.findMany).not.toHaveBeenCalled();
    expect(notifications.notifySafely).not.toHaveBeenCalled();
  });
});

describe('PriceDropQueue', () => {
  it('yalnızca bilinen işi ve marketi çalıştırır; işçi kapalıysa kuyruk kurulmaz', async () => {
    const drops = { digest: vi.fn(async () => 3) };
    const queue = new PriceDropQueue(
      testEnv({ JOBS_WORKER_ENABLED: 'false' }),
      drops as unknown as PriceDropService,
    );
    await queue.onApplicationBootstrap();
    expect(await queue.handle({ name: 'digest', data: { market: 'BG' } })).toBe(3);
    expect(drops.digest).toHaveBeenCalledWith('BG');
    await expect(queue.handle({ name: 'x', data: { market: 'BG' } })).rejects.toThrow(
      'Bilinmeyen iş',
    );
    await expect(queue.handle({ name: 'digest', data: { market: 'DE' as 'BG' } })).rejects.toThrow(
      'Bilinmeyen iş',
    );
    await queue.onModuleDestroy();
  });
});
