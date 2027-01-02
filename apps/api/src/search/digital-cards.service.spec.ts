import { describe, expect, it, vi } from 'vitest';
import { DigitalCardsService } from './digital-cards.service.js';
import type { CardSource } from './search-query.js';

const hit = (id: string, patch: Record<string, unknown> = {}) =>
  ({
    id,
    sellerId: 's1',
    categoryId: 'epin',
    listingType: 'DIGITAL',
    attrs: { k_deliveryType: 'instant', k_game: 'valorant' },
    ...patch,
  }) as unknown as CardSource;

function setup() {
  const db = {
    attributeOption: {
      findMany: vi.fn(async () => [{ value: 'valorant', imageKey: 'games/valorant/1' }]),
    },
    profile: { findMany: vi.fn(async () => [{ userId: 's1', displayName: 'Kod Evi' }]) },
    review: {
      groupBy: vi.fn(async () => [
        { sellerId: 's1', rating: 5, _count: { _all: 3 } },
        { sellerId: 's2', rating: 1, _count: { _all: 9 } },
      ]),
    },
  };
  const deliveries = {
    forListings: vi.fn(
      async (_market: string, targets: readonly { id: string }[]) =>
        new Map(targets.map((t) => [t.id, { instant: true, medianSeconds: 8 }])),
    ),
  };
  const catalog = {
    categoryNames: vi.fn(async () => new Map([['epin', 'E-Pin']])),
    optionLabels: vi.fn(
      async () =>
        new Map([
          [
            'game',
            new Map([
              ['valorant', 'Valorant'],
              ['roblox', 'Roblox'],
            ]),
          ],
        ]),
    ),
  };
  const storage = { publicUrl: (key: string) => `https://cdn.test/${key}` };
  const service = new DigitalCardsService(
    { db: () => db } as never,
    deliveries as never,
    catalog as never,
    storage as never,
    { forSeller: vi.fn(async () => ({ totalSales: 120, successRate: 0.99 })) } as never,
  );
  return { service, db };
}

describe('DigitalCardsService', () => {
  it('dijital ilan yoksa sorgu atılmaz', async () => {
    const { service, db } = setup();
    const hits = [hit('a', { listingType: 'CLASSIFIED' }), hit('b', { listingType: null })];
    await expect(service.forHits('TR', 'tr', hits)).resolves.toEqual(new Map());
    expect(db.profile.findMany).not.toHaveBeenCalled();
  });

  it('teslim süresi, oyun, tür ve satıcı bir arada; başka satıcının yorumu karışmaz', async () => {
    const { service } = setup();
    const facts = await service.forHits('TR', 'tr', [hit('a'), hit('b', { attrs: undefined })]);
    expect([...facts.keys()]).toEqual(['a']);
    expect(facts.get('a')).toEqual({
      deliveryTime: { instant: true, medianSeconds: 8 },
      game: {
        value: 'valorant',
        name: 'Valorant',
        imageUrl: 'https://cdn.test/games/valorant/1/poster.webp',
      },
      category: 'E-Pin',
      seller: { name: 'Kod Evi', rating: 5, reviewCount: 3, sales: 120, level: 'gold' },
    });
  });

  it('afişi, oyunu, adı ya da satıcısı olmayan ilan boş alanla döner', async () => {
    const { service, db } = setup();
    const manual = { k_deliveryType: 'manual' };
    const facts = await service.forHits('TR', 'tr', [
      hit('a', { attrs: { ...manual, k_game: 'roblox' } }),
      hit('b', { attrs: manual, categoryId: 'x', sellerId: 's9' }),
    ]);
    expect(facts.get('a')?.game).toEqual({ value: 'roblox', name: 'Roblox', imageUrl: null });
    expect(facts.get('b')).toMatchObject({ game: null, category: null, seller: null });
    db.attributeOption.findMany.mockClear();
    await service.forHits('TR', 'tr', [hit('c', { attrs: manual })]);
    expect(db.attributeOption.findMany).not.toHaveBeenCalled();
  });

  it('CS2 skininin dış görünümü ve aşınma değeri', async () => {
    const { service } = setup();
    const facts = await service.forHits('TR', 'tr', [
      hit('a', {
        attrs: { k_deliveryType: 'manual', k_skinExterior: 'cs2-ft', n_skinFloat: 0.15 },
      }),
      hit('b', { attrs: { k_deliveryType: 'manual', k_skinExterior: 'cs2-fn' } }),
    ]);
    expect(facts.get('a')?.skin).toEqual({ code: 'FT', wear: 0.15 });
    expect(facts.get('b')?.skin).toEqual({ code: 'FN', wear: null });
  });
});
