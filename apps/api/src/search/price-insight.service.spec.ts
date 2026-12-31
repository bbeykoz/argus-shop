import { errors, type estypes } from '@elastic/elasticsearch';
import type { CatalogService } from '../catalog/catalog.service.js';
import type { PlacesService } from '../places/places.service.js';
import { PriceInsightService } from './price-insight.service.js';
import type { SearchIndexService } from './search-index.service.js';

const LISTING = {
  id: 'own',
  categoryId: 'c',
  currency: 'TRY',
  priceMinor: 80_000_000,
  sellerId: 'me',
  placePath: ['ist', 'kad'],
  attrs: { k_brand: 'renault', k_series: 'clio', k_model: '1-0', n_year: 2020, n_km: 60_000 },
};
const peers = (prices: readonly number[], attrs: Record<string, number> = {}) =>
  prices.map((priceMinor, i) => ({ priceMinor, sellerId: `s${i}`, attrs }));

function setup(options: {
  readonly listing?: Record<string, unknown> | null;
  readonly key?: string;
  /** Kapsam başına benzer ilanlar (sorgu sırasıyla). */
  readonly found?: readonly (readonly unknown[])[];
  readonly fails?: boolean;
}) {
  let call = 0;
  const search = vi.fn(async (_request: estypes.SearchRequest) => {
    if (options.fails) throw new Error('es down');
    const hits = (options.found?.[call++] ?? []).map((_source) => ({ _source }));
    return { hits: { hits } };
  });
  const get = vi.fn(async () => {
    if (options.listing === null) {
      throw new errors.ResponseError({
        statusCode: 404,
        body: {},
        headers: {},
        warnings: [],
        meta: {} as never,
      });
    }
    return { _source: options.listing ?? LISTING };
  });
  const service = new PriceInsightService(
    { client: { search, get }, alias: () => 'idx' } as unknown as SearchIndexService,
    {
      categoryKeys: async () => ['vehicles', options.key ?? 'vehicles.cars'],
      effectiveSchema: async () => ({
        attributes: [
          { key: 'brand', type: 'SELECT' },
          { key: 'series', type: 'SELECT' },
          { key: 'rooms', type: 'SELECT' },
          { key: 'year', type: 'NUMBER' },
          { key: 'km', type: 'NUMBER' },
          { key: 'area', type: 'NUMBER' },
        ],
      }),
    } as unknown as CatalogService,
    {
      shortName: async () => ['Kadıköy', 'İstanbul'],
      lineage: async () => [{ id: 'ist' }, { id: 'kad' }],
    } as unknown as PlacesService,
  );
  return {
    search,
    service,
    insight: async () => (await service.forListing('TR', 'tr', 'own')).insight,
  };
}

const MILLION = 100_000_000;

describe('PriceInsightService', () => {
  it('yeterli ilanı olan en dar kapsam: ortanca, fark ve karar', async () => {
    const { insight } = setup({
      found: [
        peers([MILLION]),
        peers([0.9, 0.95, 1, 1.05, 1.1].map((n) => n * MILLION)),
        peers([5, 5, 5, 5, 5].map((n) => n * MILLION)),
      ],
    });
    expect(await insight()).toEqual({
      verdict: 'great',
      basis: 'TOTAL',
      value: { amountMinor: 80_000_000, currency: 'TRY' },
      median: { amountMinor: MILLION, currency: 'TRY' },
      low: { amountMinor: 95_000_000, currency: 'TRY' },
      high: { amountMinor: 105_000_000, currency: 'TRY' },
      differenceBasisPoints: -2_000,
      count: 5,
      scope: 'series',
      place: null,
    });
  });

  it('konutta metrekare fiyatı ve ilçe adı', async () => {
    const { insight } = setup({
      key: 'realEstate.housing.sale',
      listing: { ...LISTING, attrs: { k_rooms: '3-1', n_area: 100 } },
      found: [
        peers(
          [1, 1, 1, 1, 1].map((n) => n * MILLION),
          { n_area: 200 },
        ),
      ],
    });
    expect(await insight()).toMatchObject({
      verdict: 'high',
      basis: 'AREA',
      value: { amountMinor: 800_000 },
      median: { amountMinor: 500_000 },
      scope: 'district',
      place: 'Kadıköy',
    });
  });

  it('az ilan, kapsam dışı kategori, fiyatsız ya da yayında olmayan ilan: gösterge yok', async () => {
    expect(await setup({ found: [peers([MILLION, MILLION])] }).insight()).toBeNull();
    const other = setup({ key: 'vehicles.marine' });
    expect(await other.insight()).toBeNull();
    expect(other.search).not.toHaveBeenCalled();
    expect(await setup({ listing: { ...LISTING, priceMinor: null } }).insight()).toBeNull();
    expect(await setup({ listing: null }).insight()).toBeNull();
  });

  it('arama motoru yanıt vermezse sayfa düşmez', async () => {
    expect(await setup({ fails: true }).insight()).toBeNull();
  });
});

describe('estimate (Garajım, ADR-0141)', () => {
  const million = (values: readonly number[]) => values.map((n) => n * MILLION);

  it('ilanı olmayan aracın değeri: aynı kapsamlar, toplam fiyat', async () => {
    const { service, search } = setup({ found: [peers(million([0.9, 0.95, 1, 1.05, 1.1]))] });
    expect(
      await service.estimate('TR', {
        categoryId: 'c',
        attributes: { brand: 'renault', series: 'clio', year: 2020, km: 60_000 },
        placeId: null,
      }),
    ).toEqual({
      medianMinor: MILLION,
      lowMinor: 95_000_000,
      highMinor: 105_000_000,
      count: 5,
      scope: 'series',
    });
    // Modeli bilinmeyen araçta model kapsamı sorulmaz.
    expect(search).toHaveBeenCalledTimes(2);
  });

  it('evin değeri metrekare fiyatı ile alanın çarpımı', async () => {
    const { service } = setup({
      key: 'realEstate.housing.sale',
      found: [peers(million([1, 1, 1, 1, 1]), { n_area: 100 })],
    });
    const home = { categoryId: 'c', placeId: 'kad' };
    expect(
      await service.estimate('TR', { ...home, attributes: { rooms: '3-1', area: 120 } }),
    ).toMatchObject({ medianMinor: 1.2 * MILLION, scope: 'district' });
    expect(await service.estimate('TR', { ...home, attributes: { rooms: '3-1' } })).toBeNull();
  });

  it('karşılaştırması olmayan kategoride ve arama motoru kapalıyken null', async () => {
    const input = {
      categoryId: 'c',
      attributes: { brand: 'x', series: 'y', year: 1 },
      placeId: null,
    };
    expect(await setup({ key: 'animals' }).service.estimate('TR', input)).toBeNull();
    expect(await setup({ fails: true }).service.estimate('TR', input)).toBeNull();
  });
});
