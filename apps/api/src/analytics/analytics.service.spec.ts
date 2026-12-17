import { describe, expect, it, vi } from 'vitest';
import { AnalyticsService, summarize } from './analytics.service.js';

const NOW = new Date('2026-12-17T10:00:00Z');
const V = '0193a000-0000-7000-8000-00000000000a';
const V1 = '0193a000-0000-7000-8000-00000000001a';
const F = '0193a000-0000-7000-8000-00000000000b';
const F1 = '0193a000-0000-7000-8000-00000000001b';
const day = (value: string) => new Date(`${value}T00:00:00Z`);

const CATEGORIES = [
  { id: V, parentId: null, path: `/${V}/`, depth: 0, sortOrder: 1, key: 'vehicles' },
  { id: V1, parentId: V, path: `/${V}/${V1}/`, depth: 1, sortOrder: 1, key: 'vehicles.cars' },
  { id: F, parentId: null, path: `/${F}/`, depth: 0, sortOrder: 2, key: 'fashion' },
  { id: F1, parentId: F, path: `/${F}/${F1}/`, depth: 1, sortOrder: 1, key: 'fashion.shoes' },
];

function setup() {
  const queryRaw = vi.fn(async (query: { sql: string }) => {
    const sql = query.sql;
    if (sql.includes('FROM "User"')) {
      return [
        { day: '2026-12-15', n: 4n },
        { day: '2026-12-06', n: 2n },
      ];
    }
    if (sql.includes('FROM "Conversation"')) {
      return [{ day: '2026-12-16', categoryId: V1, n: 3n, amount: null }];
    }
    if (sql.includes('"itemMinor"')) {
      return [
        { day: '2026-12-16', categoryId: V1, n: 1n, amount: 150_000n },
        { day: '2026-12-12', categoryId: F1, n: 2n, amount: 5_000n },
      ];
    }
    return [
      { day: '2026-12-17', categoryId: V1, n: 2n, amount: null },
      { day: '2026-12-05', categoryId: F1, n: 1n, amount: null },
    ];
  });
  const db = {
    $queryRaw: queryRaw,
    category: { findMany: vi.fn(async () => CATEGORIES) },
    analyticsViewDay: {
      findMany: vi.fn(async () => [
        { day: day('2026-12-16'), categoryId: V1, views: 100 },
        { day: day('2026-12-17'), categoryId: V1, views: 5 },
        { day: day('2026-12-06'), categoryId: F1, views: 10 },
      ]),
    },
    analyticsActiveDay: {
      findMany: vi.fn(async () => [
        { day: day('2026-12-16'), users: 50 },
        { day: day('2026-12-17'), users: 10 },
      ]),
      findUnique: vi.fn(async () => ({ monthlyUsers: 222 })),
    },
  };
  const names = { [V]: 'Vasıta', [V1]: 'Otomobil', [F]: 'Moda', [F1]: 'Ayakkabı' } as Record<
    string,
    string
  >;
  const catalog = {
    categoryNames: vi.fn(
      async (_m: string, _l: string, ids: string[]) => new Map(ids.map((id) => [id, names[id]])),
    ),
  };
  const tracker = {
    views: vi.fn(
      async () =>
        new Map([
          [V1, 20],
          [F1, 7],
        ]),
    ),
    active: vi.fn(async () => ({ users: 60, monthlyUsers: 300 })),
  };
  const service = new AnalyticsService(
    { db: () => db } as never,
    catalog as never,
    tracker as never,
  );
  return { service, db, tracker, queryRaw };
}

const RANGE = { from: '2026-12-11', to: '2026-12-17' };

describe('AnalyticsService.overview', () => {
  it('toplamlar, önceki dönem, huni ve kök kategori kırılımı', async () => {
    const { service, queryRaw } = setup();
    const result = await service.overview('TR', 'tr', RANGE, NOW);
    if (!result.enabled) throw new Error('kapalı');
    expect(result.range).toEqual(RANGE);
    expect(result.previous).toEqual({ from: '2026-12-04', to: '2026-12-10' });
    expect(result.currency).toBe('TRY');
    expect(result.totals).toEqual({
      listings: 2,
      // Bugün tablodaki 5 yerine Redis'teki canlı sayı.
      views: 127,
      conversations: 3,
      orders: 3,
      gmvMinor: 155_000,
      newUsers: 4,
      activeUsersAvg: 55,
      activeUsersPeak: 60,
    });
    expect(result.previousTotals).toMatchObject({
      listings: 1,
      views: 10,
      newUsers: 2,
      activeUsersAvg: null,
    });
    expect(result.change).toMatchObject({ listings: 10_000, views: 117_000, activeUsersAvg: null });
    expect(result.monthlyUsers).toBe(300);
    expect(result.funnel).toEqual({
      views: 127,
      conversations: 3,
      orders: 3,
      viewToConversationBp: 236,
      conversationToOrderBp: 10_000,
      viewToOrderBp: 236,
    });
    expect(result.daily).toHaveLength(7);
    expect(result.daily.at(-1)).toEqual({
      day: '2026-12-17',
      listings: 2,
      views: 27,
      conversations: 0,
      orders: 0,
      gmvMinor: 0,
      activeUsers: 60,
      newUsers: 0,
    });
    expect(result.daily[0]).toMatchObject({ day: '2026-12-11', activeUsers: null });
    expect(result.categories).toEqual([
      {
        id: V,
        name: 'Vasıta',
        hasChildren: true,
        listings: 2,
        views: 120,
        conversations: 3,
        orders: 1,
        gmvMinor: 150_000,
      },
      {
        id: F,
        name: 'Moda',
        hasChildren: true,
        listings: 0,
        views: 7,
        conversations: 0,
        orders: 2,
        gmvMinor: 5_000,
      },
    ]);
    expect(result.category).toBeNull();
    expect(result.path).toEqual([]);
    // Önceki ve şimdiki dönem tek sorguda; gün sınırı marketin saat diliminde.
    expect(queryRaw.mock.calls[0]?.[0]).toMatchObject({
      values: expect.arrayContaining(['Europe/Istanbul']),
    });
  });

  it('kategori süzgeci alt ağacı sayar, kırılım çocuklara iner', async () => {
    const { service } = setup();
    const result = await service.overview('TR', 'tr', { ...RANGE, category: V }, NOW);
    if (!result.enabled) throw new Error('kapalı');
    expect(result.category).toEqual({ id: V, name: 'Vasıta' });
    expect(result.path).toEqual([{ id: V, name: 'Vasıta' }]);
    expect(result.totals).toMatchObject({
      listings: 2,
      views: 120,
      conversations: 3,
      orders: 1,
      gmvMinor: 150_000,
      // Kullanıcı sayıları kategoriden bağımsız.
      newUsers: 4,
    });
    expect(result.categories).toEqual([
      expect.objectContaining({ id: V1, name: 'Otomobil', hasChildren: false, views: 120 }),
    ]);
  });

  it('geçmiş dönemde canlı sayı okunmaz; aylık sayı tablodan; bilinmeyen kategori yok sayılır', async () => {
    const { service, tracker, db } = setup();
    const result = await service.overview(
      'BG',
      'bg',
      { from: '2026-12-01', to: '2026-12-07', category: 'yok' },
      NOW,
    );
    if (!result.enabled) throw new Error('kapalı');
    expect(tracker.views).not.toHaveBeenCalled();
    expect(tracker.active).not.toHaveBeenCalled();
    expect(result.monthlyUsers).toBe(222);
    expect(db.analyticsActiveDay.findUnique).toHaveBeenCalledWith({
      where: { day: day('2026-12-07') },
      select: { monthlyUsers: true },
    });
    expect(result.category).toBeNull();
    expect(result.currency).toBe('EUR');
  });

  it('Redis yoksa bugün tablodaki değer kullanılır', async () => {
    const { service, tracker } = setup();
    tracker.views.mockResolvedValueOnce(null as never);
    tracker.active.mockResolvedValue(null as never);
    const result = await service.overview('TR', 'tr', RANGE, NOW);
    if (!result.enabled) throw new Error('kapalı');
    expect(result.daily.at(-1)).toMatchObject({ views: 5, activeUsers: 10 });
    expect(result.monthlyUsers).toBe(222);
  });
});

describe('AnalyticsService.overview, Redis boşaldıysa', () => {
  it('bugünün sayısı tablodaki değerden aşağı inmez', async () => {
    const { service, tracker } = setup();
    tracker.views.mockResolvedValueOnce(new Map());
    tracker.active.mockResolvedValue({ users: 1, monthlyUsers: 1 });
    const result = await service.overview('TR', 'tr', RANGE, NOW);
    if (!result.enabled) throw new Error('kapalı');
    expect(result.daily.at(-1)).toMatchObject({ views: 5, activeUsers: 10 });
    expect(result.monthlyUsers).toBe(222);
  });
});

describe('summarize', () => {
  it('veri olmayan günler aktif kullanıcı ortalamasına girmez', () => {
    const row = {
      listings: 1,
      views: 2,
      conversations: 0,
      orders: 0,
      gmvMinor: 0,
      newUsers: 1,
    };
    expect(
      summarize([
        { ...row, day: '2026-12-01', activeUsers: 10 },
        { ...row, day: '2026-12-02', activeUsers: null },
        { ...row, day: '2026-12-03', activeUsers: 21 },
      ]),
    ).toMatchObject({
      listings: 3,
      views: 6,
      newUsers: 3,
      activeUsersAvg: 16,
      activeUsersPeak: 21,
    });
    expect(summarize([])).toMatchObject({ activeUsersAvg: null, activeUsersPeak: null });
  });
});
