import { buildDealsQuery, readDeals, type DealsInput } from './deals-query.js';

const NOW = new Date('2026-12-28T12:00:00.000Z');
const input = (extra: Partial<DealsInput> = {}): DealsInput => ({
  rules: { enabled: true, days: 7, minPercent: 10 },
  windowDays: 14,
  worlds: {
    roots: { classifieds: ['v', 'e'], secondhand: ['s'], games: ['d'] },
    storesExcluded: ['d'],
    excluded: ['j'],
  },
  page: 1,
  size: 24,
  ...extra,
});
const filters = (extra: Partial<DealsInput> = {}) =>
  buildDealsQuery(input(extra), NOW).query!.bool!.filter;

describe('buildDealsQuery', () => {
  it('son yedi gündeki düşüş: bitişine en az yedi gün kalan', () => {
    expect(filters()).toEqual([
      { range: { dropUntil: { gt: '2027-01-04T12:00:00.000Z' } } },
      { range: { dropPercent: { gte: 10 } } },
      { range: { photoCount: { gte: 1 } } },
    ]);
  });

  it('iş ilanı ve hayvan hiçbir sekmede yok', () => {
    expect(buildDealsQuery(input(), NOW).query!.bool!.must_not).toEqual([
      { terms: { categoryPath: ['j'] } },
    ]);
  });

  it('gün sayısı düşüşün göründüğü süreyi aşarsa süren her düşüş gelir', () => {
    expect(filters({ rules: { enabled: true, days: 30, minPercent: 10 } })).toContainEqual({
      range: { dropUntil: { gt: NOW.toISOString() } },
    });
  });

  it('en büyük düşüş başta, sayfa kaydırılır; dünya seçilmezse süzgeç yok', () => {
    const request = buildDealsQuery(input({ page: 3 }), NOW);
    expect(request.sort).toEqual([
      { dropPercent: { order: 'desc', unmapped_type: 'short' } },
      { publishedAt: 'desc' },
      { id: 'asc' },
    ]);
    expect(request.from).toBe(48);
    expect(request).not.toHaveProperty('post_filter');
    expect(request).not.toHaveProperty('collapse');
  });

  it('dünya yalnızca sonuçları süzer: sekme sayıları bütün fırsatlardan', () => {
    const request = buildDealsQuery(input({ world: 'classifieds' }), NOW);
    expect(request.post_filter).toEqual({ terms: { categoryPath: ['v', 'e'] } });
    expect(JSON.stringify(request.query!.bool!.filter)).not.toContain('categoryPath');
    expect(request.aggs!.w_secondhand).toEqual({ filter: { terms: { categoryPath: ['s'] } } });
  });

  it('mağaza dünyası: etkin mağaza, oyun ve e-pin hariç', () => {
    expect(buildDealsQuery(input({ world: 'stores' }), NOW).post_filter).toEqual({
      bool: {
        filter: [{ range: { storeUntil: { gt: 'now' } } }],
        must_not: [{ terms: { categoryPath: ['d'] } }],
      },
    });
  });

  it('kısa şeritte satıcı başına tek ilan', () => {
    expect(buildDealsQuery(input({ distinct: true }), NOW).collapse).toEqual({ field: 'sellerId' });
  });
});

describe('readDeals', () => {
  it('ilanlar, toplam, en büyük düşüş ve dünya sayıları', () => {
    const source = { id: 'a' };
    expect(
      readDeals({
        hits: { total: { value: 9, relation: 'eq' }, hits: [{ _index: 'x', _source: source }] },
        aggregations: {
          best: { value: 42 },
          w_classifieds: { doc_count: 5 },
          w_games: { doc_count: 1 },
        },
      } as never),
    ).toEqual({
      hits: [source],
      total: 9,
      best: 42,
      worlds: { classifieds: 5, secondhand: 0, stores: 0, games: 1 },
    });
  });

  it('fırsat yokken en büyük düşüş yok', () => {
    const empty = readDeals({
      hits: { total: 0, hits: [] },
      aggregations: { best: { value: null } },
    } as never);
    expect(empty).toMatchObject({ total: 0, best: null });
  });
});
