import type { CatalogService } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import type { SearchIndexService } from './search-index.service.js';
import { SITEMAP_PAGE_SIZE, SitemapService } from './sitemap.service.js';

function setup(responses: unknown[]) {
  const search = vi.fn(async (_request: unknown) => {
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next;
  });
  const catalog = { sitemap: vi.fn(async () => [{ id: 'c1', paths: { tr: ['vasita'] } }]) };
  const service = new SitemapService(
    {
      client: { search },
      alias: (m: string) => `argus-listings-${m.toLowerCase()}`,
    } as unknown as SearchIndexService,
    catalog as unknown as CatalogService,
  );
  return { search, catalog, service };
}

const hits = (count: number, start = 0) => ({
  hits: {
    hits: Array.from({ length: count }, (_, i) => ({
      _source: {
        id: `l${start + i}`,
        title: 'Kırmızı Clio',
        updatedAt: '2026-12-08T10:00:00.000Z',
      },
      sort: [1, `l${start + i}`],
    })),
  },
});

describe('SitemapService', () => {
  it('kategoriler katalogdan', async () => {
    const { service, catalog } = setup([]);
    expect(await service.categories('TR')).toEqual([{ id: 'c1', paths: { tr: ['vasita'] } }]);
    expect(catalog.sitemap).toHaveBeenCalledWith('TR');
  });

  it('günler marketin saat diliminde; dosya sayısı ve son değişiklik', async () => {
    const { service, search } = setup([
      {
        aggregations: {
          days: {
            buckets: [
              { key_as_string: '2026-12-07', doc_count: 3, updated: { value: 1_765_180_800_000 } },
              {
                key_as_string: '2026-12-08',
                doc_count: SITEMAP_PAGE_SIZE + 1,
                updated: { value: null },
              },
            ],
          },
        },
      },
    ]);
    expect(await service.days('BG')).toEqual([
      { day: '2026-12-07', count: 3, pages: 1, lastModified: '2025-12-08T08:00:00.000Z' },
      { day: '2026-12-08', count: SITEMAP_PAGE_SIZE + 1, pages: 2, lastModified: null },
    ]);
    const request = search.mock.calls[0]![0] as {
      index: string;
      aggs: { days: { date_histogram: { time_zone: string } } };
    };
    expect(request.index).toBe('argus-listings-bg');
    expect(request.aggs.days.date_histogram.time_zone).toBe('Europe/Sofia');
  });

  it('ilk dosya: günün ilanları, başlıktan adres parçası', async () => {
    const { service, search } = setup([hits(2)]);
    expect(await service.listings('TR', '2026-12-08', 1)).toEqual([
      { id: 'l0', slug: 'kirmizi-clio', updatedAt: '2026-12-08T10:00:00.000Z' },
      { id: 'l1', slug: 'kirmizi-clio', updatedAt: '2026-12-08T10:00:00.000Z' },
    ]);
    const request = search.mock.calls[0]![0] as Record<string, unknown>;
    expect(request.query).toEqual({
      range: {
        publishedAt: {
          gte: '2026-12-08',
          lt: '2026-12-08||+1d',
          format: 'yyyy-MM-dd',
          time_zone: 'Europe/Istanbul',
        },
      },
    });
    expect(request).not.toHaveProperty('search_after');
  });

  it('sonraki dosya önceki dosyayı search_after ile atlar; dosya yoksa boş', async () => {
    const { service, search } = setup([hits(SITEMAP_PAGE_SIZE), hits(1, SITEMAP_PAGE_SIZE)]);
    const second = await service.listings('TR', '2026-12-08', 2);
    expect(second.map((l) => l.id)).toEqual([`l${SITEMAP_PAGE_SIZE}`]);
    const [skip, read] = search.mock.calls.map(
      (c) => (c as unknown[])[0] as Record<string, unknown>,
    );
    expect(skip!._source).toBe(false);
    expect(read!.search_after).toEqual([1, `l${SITEMAP_PAGE_SIZE - 1}`]);

    const short = setup([hits(3)]);
    expect(await short.service.listings('TR', '2026-12-08', 2)).toEqual([]);
  });

  it('geçersiz gün veya sayfa 404; dizin hatası 503', async () => {
    const { service } = setup([new Error('down')]);
    for (const [day, page] of [
      ['2026-1-08', 1],
      ['2026-12-08', 0],
      ['2026-12-08', 1001],
    ] as const) {
      const error = await service.listings('TR', day, page).catch((e: unknown) => e);
      expect((error as AppException).getStatus()).toBe(404);
    }
    const error = await service.days('TR').catch((e: unknown) => e);
    expect((error as AppException).getStatus()).toBe(503);
  });
});
