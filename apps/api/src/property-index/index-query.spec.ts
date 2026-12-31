import { buildIndexQuery, readIndexStats } from './index-query.js';

const input = { categoryId: 'sale', currency: 'TRY' as const, placeId: null, placeIds: [] };
const LIMITS = { minSample: 5, minSellers: 3 };
const price = (low: number | null, median: number | null, high: number | null) => ({
  values: { '25.0': low, '50.0': median, '75.0': high },
});

describe('buildIndexQuery', () => {
  it('ülkede yer süzgeci ve yer kırılımı yok; ilanlar istenmez', () => {
    const request = buildIndexQuery(input);
    expect(request.query!.bool!.filter).toEqual([
      { term: { categoryId: 'sale' } },
      { term: { currency: 'TRY' } },
      { exists: { field: 'areaPriceMinor' } },
    ]);
    expect(Object.keys(request.aggs!)).toEqual(['price', 'sellers']);
    expect(request).toMatchObject({ size: 0, track_total_hits: true });
  });

  it('ilde yalnızca o ilin ilanları, istenen ilçelere bölünür', () => {
    const request = buildIndexQuery({ ...input, placeId: 'ist', placeIds: ['kad', 'uskudar'] });
    expect(request.query!.bool!.filter).toContainEqual({ term: { placePath: 'ist' } });
    expect(request.aggs!.places).toMatchObject({
      terms: { field: 'placePath', include: ['kad', 'uskudar'], size: 2 },
      aggs: { price: { percentiles: { percents: [25, 50, 75] } } },
    });
  });
});

describe('readIndexStats', () => {
  it('yeterli ilanı ve satıcısı olan yerin yuvarlanmış ortancası', () => {
    const stats = readIndexStats(
      {
        hits: { total: { value: 30, relation: 'eq' }, hits: [] },
        aggregations: {
          price: price(4_000_000.4, 5_000_000.6, 6_000_000),
          sellers: { value: 9 },
          places: {
            buckets: [
              { key: 'kad', doc_count: 5, price: price(7, 8, 9), sellers: { value: 3 } },
              { key: 'az-ilan', doc_count: 4, price: price(7, 8, 9), sellers: { value: 4 } },
              { key: 'tek-satici', doc_count: 9, price: price(7, 8, 9), sellers: { value: 2 } },
              {
                key: 'fiyatsiz',
                doc_count: 9,
                price: price(null, null, null),
                sellers: { value: 5 },
              },
            ],
          },
        } as never,
      },
      LIMITS,
    );
    expect(stats.total).toEqual({
      medianMinor: 5_000_001,
      lowMinor: 4_000_000,
      highMinor: 6_000_000,
      count: 30,
    });
    expect([...stats.places.keys()]).toEqual(['kad']);
  });

  it('ilan yoksa fiyat yok; toplam sayı olarak da gelebilir', () => {
    expect(readIndexStats({ hits: { total: 0, hits: [] } }, LIMITS)).toEqual({
      total: null,
      places: new Map(),
    });
    expect(readIndexStats({ hits: { hits: [] } }, LIMITS).total).toBeNull();
  });
});
