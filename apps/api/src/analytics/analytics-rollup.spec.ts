import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../config/env.js';
import { AnalyticsRollupService } from './analytics-rollup.service.js';
import { AnalyticsQueue } from './analytics.queue.js';

const NOW = new Date('2026-12-17T10:00:00Z');
const C1 = '0193a000-0000-7000-8000-0000000000c1';
const L1 = '0193a000-0000-7000-8000-000000000001';

type Sql = { sql: string; values: unknown[] };

function setup(tracker: {
  active: (market: string, day: string) => Promise<unknown>;
  views: (market: string, day: string) => Promise<Map<string, number> | null>;
  listingViews?: (market: string, day: string) => Promise<Map<string, number> | null>;
}) {
  const executed: Sql[] = [];
  const db = {
    $executeRaw: vi.fn(async (query: Sql) => {
      executed.push(query);
      return 1;
    }),
    analyticsActiveDay: { deleteMany: vi.fn(async () => ({ count: 1 })) },
    analyticsViewDay: { deleteMany: vi.fn(async () => ({ count: 2 })) },
    listingViewDay: { deleteMany: vi.fn(async () => ({ count: 0 })) },
  };
  const service = new AnalyticsRollupService(
    { db: () => db } as never,
    {
      listingViews: async () => new Map(),
      ...tracker,
    } as never,
  );
  return { service, db, executed };
}

describe('AnalyticsRollupService', () => {
  it('dünü ve bugünü yazar (büyük olan korunur); saklama süresi dışını siler', async () => {
    const days: string[] = [];
    const { service, db, executed } = setup({
      active: async (_m, day) => {
        days.push(day);
        return { users: 3, monthlyUsers: 9 };
      },
      views: async (_m, day) => (day === '2026-12-17' ? new Map([[C1, 4]]) : new Map()),
    });
    await expect(service.rollup('TR', NOW)).resolves.toEqual({ days: 2, views: 1, removed: 3 });
    expect(days).toEqual(['2026-12-16', '2026-12-17']);
    expect(executed).toHaveLength(3);
    expect(executed[0]?.sql).toContain('GREATEST("AnalyticsActiveDay"."users"');
    expect(executed[0]?.values).toEqual([new Date('2026-12-16T00:00:00Z'), 3, 9]);
    expect(executed[2]?.sql).toContain('GREATEST("AnalyticsViewDay"."views"');
    expect(executed[2]?.values).toEqual([new Date('2026-12-17T00:00:00Z'), C1, 4]);
    expect(db.analyticsActiveDay.deleteMany).toHaveBeenCalledWith({
      where: { day: { lt: new Date('2024-12-17T00:00:00Z') } },
    });
  });

  it('ilan bazında sayılar tek sorguda yazılır, silinmiş ilan atlanır; eski günler silinir', async () => {
    const { service, db, executed } = setup({
      active: async () => null,
      views: async () => null,
      listingViews: async (_m, day) => (day === '2026-12-16' ? new Map([[L1, 7]]) : null),
    });
    await service.rollup('TR', NOW);
    expect(executed).toHaveLength(1);
    expect(executed[0]?.sql).toContain('JOIN "Listing" l');
    expect(executed[0]?.sql).toContain('GREATEST("ListingViewDay"."views"');
    expect(executed[0]?.values).toEqual([new Date('2026-12-16T00:00:00Z'), [L1], [7]]);
    // En uzun dönem 90 gün; önceki dönemle karşılaştırılır: 180 gün saklanır.
    expect(db.listingViewDay.deleteMany).toHaveBeenCalledWith({
      where: { day: { lt: new Date('2026-06-20T00:00:00Z') } },
    });
  });

  it('Redis yoksa gün atlanır, kayıtlı satırlar korunur', async () => {
    const { service, executed } = setup({ active: async () => null, views: async () => null });
    await expect(service.rollup('BG', NOW)).resolves.toEqual({ days: 0, views: 0, removed: 3 });
    expect(executed).toHaveLength(0);
  });
});

describe('AnalyticsQueue', () => {
  const rollups = { rollup: vi.fn(async () => ({ days: 2 })) };
  const queue = new AnalyticsQueue(
    { JOBS_WORKER_ENABLED: false } as Env,
    rollups as unknown as AnalyticsRollupService,
  );

  it('özet işini marketle çalıştırır; bilinmeyen iş reddedilir', async () => {
    await expect(queue.handle({ name: 'rollup', data: { market: 'BG' } }, NOW)).resolves.toEqual({
      days: 2,
    });
    expect(rollups.rollup).toHaveBeenCalledWith('BG', NOW);
    await expect(queue.handle({ name: 'x', data: {} })).rejects.toThrow('Bilinmeyen iş');
    await queue.onApplicationBootstrap();
    await queue.onModuleDestroy();
  });
});
