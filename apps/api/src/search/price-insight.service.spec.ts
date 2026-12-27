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
    } as unknown as CatalogService,
    { shortName: async () => ['Kadıköy', 'İstanbul'] } as unknown as PlacesService,
  );
  return { search, insight: async () => (await service.forListing('TR', 'tr', 'own')).insight };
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
