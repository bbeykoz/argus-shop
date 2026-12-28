import type { estypes } from '@elastic/elasticsearch';
import { applyMarketOverrides } from '@argus/config';
import type { CatalogService } from '../catalog/catalog.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import type { PlaceRow, PlacesService } from '../places/places.service.js';
import type { SearchIndexService } from '../search/search-index.service.js';
import { PropertyIndexQueue } from './property-index.queue.js';
import { PropertyIndexService } from './property-index.service.js';

const NOW = new Date('2026-12-30T09:00:00.000Z');
const day = (value: string) => new Date(`${value}T00:00:00.000Z`);

const row = (id: string, name: string, parentId: string | null = null): PlaceRow => ({
  id,
  code: id,
  parentId,
  level: parentId === null ? 1 : parentId === 'ist' ? 2 : 3,
  name,
  nameLatin: name,
  lat: 41,
  lng: 29,
});
const PLACES = [
  row('ist', 'İstanbul'),
  row('ank', 'Ankara'),
  row('kad', 'Kadıköy', 'ist'),
  row('usk', 'Üsküdar', 'ist'),
  row('moda', 'Moda', 'kad'),
];

const bucket = (median: number, count = 20) => ({
  price: { values: { '25.0': median * 0.8, '50.0': median, '75.0': median * 1.2 } },
  sellers: { value: 6 },
  doc_count: count,
});

interface Point {
  readonly scope: string;
  readonly kind: 'SALE' | 'RENT';
  readonly week: Date;
  readonly medianMinor: bigint;
}

function setup(options: { points?: readonly Point[]; fails?: boolean; hidden?: boolean } = {}) {
  /** Kategori → yer → ortanca; `all` sorgunun tamamı. */
  const medians: Record<string, Record<string, number>> = {
    sale: { ist: 6_000_000, ank: 3_000_000, kad: 9_000_000, usk: 7_000_000 },
    rent: { ist: 25_000, kad: 37_500 },
  };
  const search = vi.fn(async (request: estypes.SearchRequest) => {
    if (options.fails) throw new Error('es down');
    const filter = JSON.stringify(request.query);
    const values = medians[filter.includes('"sale"') ? 'sale' : 'rent']!;
    const include = (request.aggs?.places?.terms?.include ?? []) as string[];
    return {
      hits: { total: { value: 40, relation: 'eq' }, hits: [] },
      aggregations: {
        ...bucket(5_000_000 / (values === medians.sale ? 1 : 200)),
        places: {
          buckets: include
            .filter((id) => values[id])
            .map((key) => ({ key, ...bucket(values[key]!) })),
        },
      },
    };
  });
  const propertyIndexPoint = {
    findMany: vi.fn(async (query: { where: { scope?: string } }) =>
      (options.points ?? []).filter((p) => !query.where.scope || p.scope === query.where.scope),
    ),
    deleteMany: vi.fn((query: unknown) => ({ delete: query })),
    createMany: vi.fn((query: { data: Point[] }) => ({ create: query })),
  };
  const $transaction = vi.fn(async (writes: unknown[]) => writes);
  const service = new PropertyIndexService(
    { db: () => ({ propertyIndexPoint, $transaction }) } as unknown as DatabaseRouter,
    { client: { search }, alias: () => 'idx' } as unknown as SearchIndexService,
    {
      idsByKeys: async (_: string, keys: string[]) =>
        options.hidden ? [] : [keys[0]!.split('.').at(-1)!],
    } as unknown as CatalogService,
    { list: async () => PLACES } as unknown as PlacesService,
  );
  return { service, search, propertyIndexPoint, $transaction };
}

const lira = (amountMinor: number) => ({ amountMinor, currency: 'TRY' });

describe('PropertyIndexService.view', () => {
  it('ülke: iller ada göre sıralı, fiyatı bilinmeyen il de listede', async () => {
    const { service } = setup();
    const view = await service.view('TR', 'tr', [], NOW);
    expect(view).toMatchObject({
      path: [],
      currency: 'TRY',
      sale: { median: lira(5_000_000), low: lira(4_000_000), high: lira(6_000_000), count: 40 },
      rent: { median: lira(25_000) },
      years: 16.7,
      change: { sale: null, rent: null },
      history: [],
      categories: { sale: 'sale', rent: 'rent' },
    });
    // Zemin noktaları en alt düzeydendir (burada tek mahalle).
    expect(view.dots).toEqual([[29, 41]]);
    expect(view.areas.map((area) => [area.slug, area.sale?.median.amountMinor, area.rent])).toEqual(
      [
        ['ankara', 3_000_000, null],
        ['istanbul', 6_000_000, expect.objectContaining({ median: lira(25_000) })],
      ],
    );
  });

  it('il: yalnızca o ilin ilanları ve ilçeleri', async () => {
    const { service, search } = setup();
    const view = await service.view('TR', 'tr', ['istanbul'], NOW);
    expect(view.path).toEqual([{ id: 'ist', name: 'İstanbul', slug: 'istanbul' }]);
    expect(view.areas.map((area) => area.slug)).toEqual(['kadikoy', 'uskudar']);
    expect(view.sale?.count).toBe(40);
    expect(view.dots).toHaveLength(1);
    // Ankara'nın altında mahalle yok.
    expect((await service.view('TR', 'tr', ['ankara'], NOW)).dots).toEqual([]);
    expect(JSON.stringify(search.mock.calls[0]![0].query)).toContain('{"placePath":"ist"}');
  });

  it('ilçe: kendi fiyatı ve karşılaştırma için kardeş ilçeler', async () => {
    const { service } = setup();
    const view = await service.view('TR', 'tr', ['istanbul', 'kadikoy'], NOW);
    expect(view.path.map((part) => part.slug)).toEqual(['istanbul', 'kadikoy']);
    expect(view.sale?.median).toEqual(lira(9_000_000));
    expect(view.years).toBe(20);
    expect(view.areas.map((area) => area.slug)).toEqual(['kadikoy', 'uskudar']);
    // Üsküdar'ın kiralık fiyatı bilinmiyor.
    const uskudar = await service.view('TR', 'tr', ['istanbul', 'uskudar'], NOW);
    expect(uskudar).toMatchObject({ rent: null, years: null });
  });

  it('geçmiş: haftalar aralıksız, eksik hafta boş; üç aylık değişim', async () => {
    const point = (kind: 'SALE' | 'RENT', week: string, medianMinor: bigint): Point => ({
      scope: 'all',
      kind,
      week: day(week),
      medianMinor,
    });
    const { service } = setup({
      points: [
        point('SALE', '2026-10-05', 4_000_000n),
        point('SALE', '2026-10-19', 4_200_000n),
        point('RENT', '2026-10-12', 24_000n),
      ],
    });
    const view = await service.view('TR', 'tr', [], NOW);
    expect(view.history).toEqual([
      { week: '2026-10-05', sale: 4_000_000, rent: null },
      { week: '2026-10-12', sale: null, rent: 24_000 },
      { week: '2026-10-19', sale: 4_200_000, rent: null },
    ]);
    expect(view.change).toEqual({ sale: 2_500, rent: 417 });
  });

  it('bilinmeyen yer 404, arama motoru yanıt vermezse 503', async () => {
    const { service } = setup();
    await expect(service.view('TR', 'tr', ['kadikoy'], NOW)).rejects.toMatchObject({
      status: 404,
    });
    await expect(setup({ fails: true }).service.view('TR', 'tr', [], NOW)).rejects.toMatchObject({
      status: 503,
    });
  });

  it('kategori markette kapalıysa sorgu yapılmaz', async () => {
    const { service, search } = setup({ hidden: true });
    expect(await service.view('TR', 'tr', [], NOW)).toMatchObject({
      sale: null,
      categories: { sale: null, rent: null },
    });
    expect(search).not.toHaveBeenCalled();
  });

  it('endeks kapalıysa sayfa, harita ve kayıt yok', async () => {
    const { service, search } = setup();
    applyMarketOverrides('TR', { priceInsight: { propertyIndex: { enabled: false } } });
    await expect(service.view('TR', 'tr', [], NOW)).rejects.toMatchObject({ status: 404 });
    expect(await service.listed('TR', NOW)).toEqual({ items: [] });
    expect(await service.snapshot('TR', NOW)).toBe(0);
    expect(search).not.toHaveBeenCalled();
    applyMarketOverrides('TR', {});
  });
});

describe('PropertyIndexService.snapshot', () => {
  it('ülke, il ve ilçe için haftanın kaydı; mahalle yok, eski kayıt silinir', async () => {
    const { service, propertyIndexPoint, $transaction } = setup();
    // Satılıkta ülke + 4 yer, kiralıkta ülke + 2 yer.
    expect(await service.snapshot('TR', NOW)).toBe(8);
    const { data } = propertyIndexPoint.createMany.mock.calls[0]![0];
    expect(data).toContainEqual({
      scope: 'kad',
      kind: 'SALE',
      week: day('2026-12-28'),
      medianMinor: 9_000_000n,
      currency: 'TRY',
      count: 20,
    });
    expect(data.filter((point) => point.scope === 'all')).toHaveLength(2);
    expect(propertyIndexPoint.deleteMany).toHaveBeenCalledWith({
      where: { OR: [{ week: day('2026-12-28') }, { week: { lt: day('2024-01-01') } }] },
    });
    expect($transaction).toHaveBeenCalledTimes(1);
  });

  it('kuyruk işi marketin kaydını alır; bilinmeyen iş ve market hatadır', async () => {
    const { service } = setup();
    const queue = new PropertyIndexQueue({ JOBS_WORKER_ENABLED: false } as never, service);
    await queue.onApplicationBootstrap();
    expect(await queue.handle({ name: 'snapshot', data: { market: 'TR' } }, NOW)).toBe(8);
    await expect(queue.handle({ name: 'other', data: { market: 'TR' } })).rejects.toThrow(
      /Bilinmeyen iş/,
    );
    await expect(queue.handle({ name: 'snapshot', data: {} })).rejects.toThrow(/Bilinmeyen market/);
    await queue.onModuleDestroy();
  });
});

describe('PropertyIndexService.listed', () => {
  it('kaydı olan yerlerin adres parçaları; ülke kaydı ve silinmiş yer yok', async () => {
    const point = (scope: string): Point => ({
      scope,
      kind: 'SALE',
      week: day('2026-12-28'),
      medianMinor: 1n,
    });
    const { service } = setup({ points: ['all', 'usk', 'ist', 'gone'].map(point) });
    expect(await service.listed('TR', NOW)).toEqual({
      items: [['istanbul'], ['istanbul', 'uskudar']],
    });
  });
});
