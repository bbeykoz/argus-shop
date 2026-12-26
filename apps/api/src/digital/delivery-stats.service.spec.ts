import { vi } from 'vitest';
import {
  DeliveryStatsService,
  medianSeconds,
  type DeliveryStatsRow,
  type DeliveryTarget,
} from './delivery-stats.service.js';

const row = (values: Partial<DeliveryStatsRow>): DeliveryStatsRow => ({
  id: 'a',
  ownCount: null,
  ownMedian: null,
  alikeCount: null,
  alikeMedian: null,
  ...values,
});
const rules = { minOrders: 3 };

describe('medianSeconds', () => {
  it('ilanın kendi teslimleri yeterliyse onlar kullanılır', () => {
    const own = { ownCount: 3, ownMedian: 38.4, alikeCount: 90, alikeMedian: 600 };
    expect(medianSeconds(row(own), rules)).toBe(38);
  });

  it('kendi teslimi azsa satıcının aynı türdeki teslimleri; o da azsa gösterilmez', () => {
    const few = { ownCount: 2, ownMedian: 5, alikeCount: 4, alikeMedian: 120 };
    expect(medianSeconds(row(few), rules)).toBe(120);
    expect(medianSeconds(row({ ...few, alikeCount: 2 }), rules)).toBeNull();
    expect(medianSeconds(row({}), rules)).toBeNull();
    expect(medianSeconds(undefined, rules)).toBeNull();
  });

  it('aynı saniyede teslim 0 olur, eksiye düşmez', () => {
    expect(medianSeconds(row({ ownCount: 5, ownMedian: -0.2 }), rules)).toBe(0);
  });
});

const target = (id: string, delivery: DeliveryTarget['delivery'] = 'MANUAL'): DeliveryTarget => ({
  id,
  sellerId: 's',
  categoryId: 'c',
  delivery,
});
const now = new Date('2026-12-27T10:00:00Z');

function setup(rows: unknown[] = []) {
  const cache = new Map<string, string>();
  const redis = {
    mget: vi.fn(async (keys: string[]) => keys.map((key) => cache.get(key) ?? null)),
    pipeline: () => {
      const writes: [string, string][] = [];
      return {
        set: (key: string, value: string) => writes.push([key, value]),
        exec: async () => writes.forEach(([key, value]) => cache.set(key, value)),
      };
    },
  };
  const ready = vi.fn(async () => redis);
  const $queryRaw = vi.fn(async (..._args: unknown[]) => rows);
  const catalog = {
    categoryNames: vi.fn(async () => new Map([['c', 'E-Pin']])),
    optionLabels: vi.fn(async () => new Map([['game', new Map([['valorant', 'Valorant']])]])),
  };
  const service = new DeliveryStatsService(
    { db: () => ({ $queryRaw }) } as never,
    { ready } as never,
    catalog as never,
  );
  return { service, ready, $queryRaw };
}

describe('Teslim süresi okuma', () => {
  it('ilan yoksa hiçbir yere sorulmaz', async () => {
    const { service, ready } = setup();
    await expect(service.forListings('TR', [])).resolves.toEqual(new Map());
    expect(ready).not.toHaveBeenCalled();
  });

  it('hesaplanan süre önbelleğe yazılır; az veri de (null) yeniden sorulmaz', async () => {
    const { service, $queryRaw } = setup([row({ id: 'a', ownCount: 4, ownMedian: 90 })]);
    const targets = [target('a', 'INSTANT'), target('b')];
    const expected = new Map([
      ['a', { instant: true, medianSeconds: 90 }],
      ['b', { instant: false, medianSeconds: null }],
    ]);
    await expect(service.forListings('TR', targets, now)).resolves.toEqual(expected);
    await expect(service.forListings('TR', targets, now)).resolves.toEqual(expected);
    expect($queryRaw).toHaveBeenCalledTimes(1);
  });

  it('Redis kapalıyken hesaplanır; veritabanı da yanıt vermezse süresiz döner', async () => {
    const { service, ready, $queryRaw } = setup([row({ id: 'a', ownCount: 4, ownMedian: 90 })]);
    ready.mockRejectedValue(new Error('redis down'));
    const seconds = async () =>
      (await service.forListings('TR', [target('a')], now)).get('a')?.medianSeconds;
    await expect(seconds()).resolves.toBe(90);
    $queryRaw.mockRejectedValueOnce(new Error('db down'));
    await expect(seconds()).resolves.toBeNull();
  });
});

describe('Son teslimatlar', () => {
  const delivered = (game: string | null, categoryId = 'c', seconds = 12.4) => ({
    categoryId,
    game,
    seconds,
    deliveredAt: now,
  });

  it('oyunun ve türün adı döner; adı bulunamayan tür atlanır', async () => {
    const { service } = setup([
      delivered('valorant'),
      delivered(null, 'c', -1),
      delivered('bilinmeyen'),
      delivered('valorant', 'silinmis'),
    ]);
    const base = { category: 'E-Pin', deliveredAt: now.toISOString() };
    await expect(service.recent('TR', 'tr', 'valorant', now)).resolves.toEqual([
      { ...base, game: 'Valorant', seconds: 12 },
      { ...base, game: null, seconds: 0 },
      { ...base, game: null, seconds: 12 },
    ]);
  });

  it('az teslimatta liste boştur', async () => {
    const { service } = setup([delivered('valorant'), delivered('valorant')]);
    await expect(service.recent('TR', 'tr')).resolves.toEqual([]);
  });
});
