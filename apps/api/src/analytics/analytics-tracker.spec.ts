import { describe, expect, it, vi } from 'vitest';
import { fakeRedisService } from '../../test/fake-redis.js';
import { ActivityInterceptor } from './activity.interceptor.js';
import { AnalyticsTracker } from './analytics-tracker.service.js';

const NOW = new Date('2026-12-17T10:00:00Z');
const LISTING = '0193a000-0000-7000-8000-000000000001';
const CATEGORY = '0193a000-0000-7000-8000-0000000000c1';

function setup(listing: { status: string; categoryId: string } | null = null) {
  const redis = fakeRedisService();
  const db = { listing: { findUnique: vi.fn(async () => listing) } };
  const tracker = new AnalyticsTracker(redis.service as never, { db: () => db } as never);
  return { tracker, redis: redis.client, db };
}

describe('AnalyticsTracker', () => {
  it('aktif kullanıcıyı günün kümesine ekler; süreç içinde tekrar Redis’e gitmez', async () => {
    const { tracker, redis } = setup();
    const pfadd = vi.spyOn(redis, 'pfadd');
    await tracker.touch('TR', 'u1', NOW);
    await tracker.touch('TR', 'u1', NOW);
    await tracker.touch('TR', 'u2', NOW);
    expect(pfadd).toHaveBeenCalledTimes(2);
    expect(await redis.pfcount('analytics:tr:active:2026-12-17')).toBe(2);
    expect(redis.ttls.get('analytics:tr:active:2026-12-17')).toBe(40 * 86_400);
    expect(await tracker.active('TR', '2026-12-17')).toEqual({ users: 2, monthlyUsers: 2 });
  });

  it('aylık sayı son 30 günün birleşimidir', async () => {
    const { tracker } = setup();
    await tracker.touch('BG', 'u1', new Date('2026-11-20T10:00:00Z'));
    await tracker.touch('BG', 'u2', new Date('2026-12-10T10:00:00Z'));
    await tracker.touch('BG', 'u1', NOW);
    // 17.11 pencerenin dışında.
    await tracker.touch('BG', 'u3', new Date('2026-11-17T10:00:00Z'));
    expect(await tracker.active('BG', '2026-12-17')).toEqual({ users: 1, monthlyUsers: 2 });
  });

  it('Redis yoksa sayım atlanır, istek bozulmaz', async () => {
    const db = {
      listing: { findUnique: vi.fn(async () => ({ status: 'ACTIVE', categoryId: CATEGORY })) },
    };
    const failing = { ready: async () => Promise.reject(new Error('kapalı')) };
    const tracker = new AnalyticsTracker(failing as never, { db: () => db } as never);
    await expect(tracker.touch('TR', 'u1', NOW)).resolves.toBeUndefined();
    await expect(tracker.recordView('TR', LISTING, NOW)).resolves.toBe(false);
    await expect(tracker.active('TR', '2026-12-17')).resolves.toBeNull();
    await expect(tracker.views('TR', '2026-12-17')).resolves.toBeNull();
    await expect(tracker.listingViews('TR', '2026-12-17')).resolves.toBeNull();
  });

  it('yayındaki ilanın görüntülemesi kategorisine sayılır', async () => {
    const { tracker, redis } = setup({ status: 'ACTIVE', categoryId: CATEGORY });
    await expect(tracker.recordView('TR', LISTING, NOW)).resolves.toBe(true);
    await tracker.recordView('TR', LISTING, NOW);
    expect(await redis.hgetall('analytics:tr:views:2026-12-17')).toEqual({ [CATEGORY]: '2' });
    expect(redis.ttls.get('analytics:tr:views:2026-12-17')).toBe(3 * 86_400);
    expect(await tracker.views('TR', '2026-12-17')).toEqual(new Map([[CATEGORY, 2]]));
  });

  it('görüntüleme ilanın kendi sayacına da yazılır (satıcının özeti)', async () => {
    const { tracker, redis } = setup({ status: 'ACTIVE', categoryId: CATEGORY });
    await tracker.recordView('TR', LISTING, NOW);
    await tracker.recordView('TR', LISTING, NOW);
    expect(await redis.hgetall('analytics:tr:listing-views:2026-12-17')).toEqual({
      [LISTING]: '2',
    });
    expect(redis.ttls.get('analytics:tr:listing-views:2026-12-17')).toBe(3 * 86_400);
    expect(await tracker.listingViews('TR', '2026-12-17')).toEqual(new Map([[LISTING, 2]]));
  });

  it('geçersiz kimlik, bulunmayan ve yayında olmayan ilan sayılmaz', async () => {
    await expect(setup().tracker.recordView('TR', 'abc', NOW)).resolves.toBe(false);
    await expect(setup().tracker.recordView('TR', LISTING, NOW)).resolves.toBe(false);
    const draft = setup({ status: 'DRAFT', categoryId: CATEGORY });
    await expect(draft.tracker.recordView('TR', LISTING, NOW)).resolves.toBe(false);
  });

  it('sayaçtaki bozuk alan ve değer yok sayılır', async () => {
    const { tracker, redis } = setup();
    await redis.hset('analytics:tr:views:2026-12-17', { bozuk: '5', [CATEGORY]: 'x' });
    expect(await tracker.views('TR', '2026-12-17')).toEqual(new Map([[CATEGORY, 0]]));
  });
});

describe('ActivityInterceptor', () => {
  const context = (authUser: unknown, type = 'http') =>
    ({
      getType: () => type,
      switchToHttp: () => ({ getRequest: () => ({ authUser }) }),
    }) as never;
  const next = { handle: vi.fn(() => 'yanıt') } as never;

  it('giriş yapmış kullanıcıyı (mağaza çalışanını kendi kimliğiyle) sayar', () => {
    const touch = vi.fn(async () => undefined);
    const interceptor = new ActivityInterceptor({ touch } as never);
    expect(interceptor.intercept(context({ market: 'TR', userId: 'u1' }), next)).toBe('yanıt');
    interceptor.intercept(context({ market: 'BG', userId: 'owner', actorId: 'staff' }), next);
    interceptor.intercept(context(undefined), next);
    interceptor.intercept(context({ market: 'TR', userId: 'u9' }, 'ws'), next);
    expect(touch.mock.calls).toEqual([
      ['TR', 'u1'],
      ['BG', 'staff'],
    ]);
  });
});
