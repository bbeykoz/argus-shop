import { getMarketConfig } from '@argus/config';
import { slugify } from '@argus/i18n';
import type { Market } from '@argus/types';
import type { estypes } from '@elastic/elasticsearch';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import { SearchIndexService } from './search-index.service.js';

/** Bir site haritası dosyasındaki en fazla ilan (protokol sınırı 50.000; dosyalar küçük kalsın). */
export const SITEMAP_PAGE_SIZE = 10_000;

export interface SitemapDay {
  /** Marketin saat diliminde yayın günü (`yyyy-MM-dd`). */
  readonly day: string;
  readonly count: number;
  /** Bu günün dosya sayısı (`SITEMAP_PAGE_SIZE` ilan başına bir dosya). */
  readonly pages: number;
  readonly lastModified: string | null;
}

export interface SitemapListing {
  readonly id: string;
  readonly slug: string;
  readonly updatedAt: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Site haritası kaynağı (Faz 3d, ADR-0022). İlanlar arama dizininden okunur: dizinde yalnızca
 * herkese açık ilanlar var (satıcı, kategori ve durum görünürlüğü dizinlemede uygulanır).
 * İlanlar yayın gününe göre parçalanır; gün kimliği sabit olduğundan dosya adresleri değişmez.
 */
@Injectable()
export class SitemapService {
  private readonly logger = new Logger(SitemapService.name);

  constructor(
    private readonly index: SearchIndexService,
    private readonly catalog: CatalogService,
  ) {}

  categories(market: Market) {
    return this.catalog.sitemap(market);
  }

  /** Yayında ilanı olan günler, ilan sayısı ve son değişiklik. */
  async days(market: Market): Promise<SitemapDay[]> {
    const response = await this.run(market, {
      size: 0,
      query: { exists: { field: 'publishedAt' } },
      aggs: {
        days: {
          date_histogram: {
            field: 'publishedAt',
            calendar_interval: 'day',
            time_zone: getMarketConfig(market).timeZone,
            format: 'yyyy-MM-dd',
            min_doc_count: 1,
          },
          aggs: { updated: { max: { field: 'updatedAt' } } },
        },
      },
    });
    const agg = response.aggregations?.days as
      estypes.AggregationsDateHistogramAggregate | undefined;
    const buckets = (agg?.buckets ?? []) as estypes.AggregationsDateHistogramBucket[];
    return buckets.map((bucket) => {
      const updated = bucket.updated as estypes.AggregationsMaxAggregate | undefined;
      return {
        day: bucket.key_as_string ?? '',
        count: bucket.doc_count,
        pages: Math.ceil(bucket.doc_count / SITEMAP_PAGE_SIZE),
        lastModified:
          updated?.value === null || updated?.value === undefined
            ? null
            : new Date(updated.value).toISOString(),
      };
    });
  }

  /**
   * Bir günün bir dosyası (1'den). Önceki dosyalar `search_after` ile yalnızca sıralama
   * değerleri okunarak atlanır (derin `from` sınırı yok).
   */
  async listings(market: Market, day: string, page: number): Promise<SitemapListing[]> {
    if (!DAY.test(day) || !Number.isInteger(page) || page < 1 || page > 1000) {
      throw new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
    }
    const base: estypes.SearchRequest = {
      size: SITEMAP_PAGE_SIZE,
      query: {
        range: {
          publishedAt: {
            gte: day,
            lt: `${day}||+1d`,
            format: 'yyyy-MM-dd',
            time_zone: getMarketConfig(market).timeZone,
          },
        },
      },
      sort: [{ publishedAt: { order: 'asc' } }, { id: { order: 'asc' } }],
      track_total_hits: false,
    };
    let after: estypes.SortResults | undefined;
    for (let skip = 1; skip < page; skip += 1) {
      const response = await this.run(market, {
        ...base,
        _source: false,
        ...(after ? { search_after: after } : {}),
      });
      const last = response.hits.hits.at(-1);
      if (!last || response.hits.hits.length < SITEMAP_PAGE_SIZE) return [];
      after = last.sort;
    }
    const response = await this.run<{ id: string; title: string; updatedAt: string }>(market, {
      ...base,
      _source: ['id', 'title', 'updatedAt'],
      ...(after ? { search_after: after } : {}),
    });
    return response.hits.hits.flatMap((hit) =>
      hit._source
        ? [
            {
              id: hit._source.id,
              slug: slugify(hit._source.title),
              updatedAt: hit._source.updatedAt,
            },
          ]
        : [],
    );
  }

  private async run<T = unknown>(market: Market, request: estypes.SearchRequest) {
    try {
      return await this.index.client.search<T>({ index: this.index.alias(market), ...request });
    } catch (error) {
      this.logger.error(`Site haritası (${market}) başarısız: ${(error as Error).message}`);
      throw new AppException('common.errors.unavailable', HttpStatus.SERVICE_UNAVAILABLE);
    }
  }
}
