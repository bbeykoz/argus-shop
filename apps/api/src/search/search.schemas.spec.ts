import { searchQuerySchema, suggestQuerySchema } from './search.schemas.js';

const ID = '0b6c2a5e-3f1d-4c3b-9a7e-1f2d3c4b5a69';
const codes = (input: Record<string, string>) => {
  const result = searchQuerySchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((i) => `${i.path.join('.')}:${i.message}`);
};

describe('searchQuerySchema', () => {
  it('parametreleri ve kategori alanlarını ayrıştırır', () => {
    const parsed = searchQuerySchema.parse({
      q: '  clio  ',
      category: ID,
      near: '41.01,28.97',
      radiusKm: '25',
      priceMin: '100000',
      priceMax: '200000',
      safePay: 'true',
      business: 'false',
      since: '7d',
      sort: 'attr:km:asc',
      page: '2',
      size: '12',
      interpret: 'false',
      'a.brand': 'renault, fiat,,',
      'a.year.min': '2018',
      'a.km.max': '100000,5',
      'a.damageRecord': 'false',
    });
    expect(parsed).toEqual({
      q: 'clio',
      category: ID,
      near: { lat: 41.01, lng: 28.97 },
      radiusKm: 25,
      priceMin: 100000,
      priceMax: 200000,
      safePay: true,
      business: false,
      since: '7d',
      sort: { attribute: 'km', direction: 'asc' },
      page: 2,
      size: 12,
      interpret: false,
      attributes: {
        brand: { values: ['renault', 'fiat'] },
        year: { min: 2018 },
        km: { max: 100000.5 },
        damageRecord: { values: ['false'] },
      },
    });
    expect(searchQuerySchema.parse({})).toEqual({ attributes: {} });
  });

  it('sayı olmayan aralık değeri ve boş değer yok sayılır', () => {
    expect(searchQuerySchema.parse({ 'a.year.min': 'abc', 'a.brand': ' , ' }).attributes).toEqual({
      year: {},
      brand: {},
    });
  });

  it('bilinmeyen parametre, konumsuz yakınlık ve ters aralık reddedilir', () => {
    expect(codes({ foo: '1' })).toEqual(['foo:argus.unknownParameter']);
    expect(codes({ 'a.brand.avg': '1' })).toEqual(['a.brand.avg:argus.unknownParameter']);
    expect(codes({ sort: 'popular' })).toEqual([]);
    // Çok satanlar ve fiyatı düşenler yalnızca mağaza ürünlerinde (giydirme d3).
    expect(codes({ sort: 'bestselling' })).toEqual(['sort:argus.storeRequired']);
    expect(codes({ sort: 'bestselling', store: 'true' })).toEqual([]);
    expect(codes({ priceDrop: 'true' })).toEqual(['priceDrop:argus.storeRequired']);
    expect(codes({ priceDrop: 'true', store: 'false' })).toEqual(['priceDrop:argus.storeRequired']);
    expect(codes({ priceDrop: 'true', store: 'true' })).toEqual([]);
    // Mağaza bölümü (giydirme d4): bilinen bölüm, yalnızca mağaza ürünlerinde.
    expect(codes({ department: 'women', store: 'true' })).toEqual([]);
    expect(codes({ department: 'women' })).toEqual(['department:argus.storeRequired']);
    expect(codes({ department: 'yok', store: 'true' })[0]).toMatch(/^department:/);
    expect(codes({ sort: 'nearest' })).toEqual(['sort:argus.locationRequired']);
    expect(codes({ sort: 'nearest', place: ID })).toEqual([]);
    expect(codes({ radiusKm: '10', place: ID })).toEqual(['radiusKm:argus.locationRequired']);
    expect(codes({ priceMin: '5', priceMax: '4' })).toEqual(['priceMin:argus.invalidRange']);
    expect(codes({ near: '91,10' })).toEqual(['near:argus.invalidLocation']);
  });

  it('biçim hataları', () => {
    for (const input of <Record<string, string>[]>[
      { near: 'x' },
      { category: 'abc' },
      { sort: 'random' },
      { sort: 'attr:1x:asc' },
      { page: '201' },
      { size: '49' },
      { priceMin: '-1' },
      { priceMin: '1.5' },
      { since: '1y' },
      { safePay: 'yes' },
      { cursor: 'a b' },
    ]) {
      expect(codes(input)).toHaveLength(1);
    }
  });

  it('fotoğraf aramasının kimliği UUID olmalı', () => {
    expect(searchQuerySchema.parse({ similarTo: ID })).toMatchObject({ similarTo: ID });
    expect(codes({ similarTo: 'x' })).toHaveLength(1);
  });

  it('öneri sorgusu', () => {
    expect(suggestQuerySchema.parse({ q: ' tel ' })).toEqual({ q: 'tel' });
    expect(suggestQuerySchema.safeParse({ q: ' ' }).success).toBe(false);
    expect(suggestQuerySchema.safeParse({ q: 'a', x: '1' }).success).toBe(false);
  });
});
