import { getMarketConfig } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import { catalogImageUrls } from '../catalog/catalog-images.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import { StorageService } from '../storage/storage.service.js';
import { attrField } from './search-document.js';
import { SearchIndexService } from './search-index.service.js';
import { matchingAll } from './search-query.js';

const GAME = 'game';
/** Belirli bir oyun değil: popüler sayılmaz. */
const OTHER = 'other';
/** Oyunun ilanı olan türler, çok ilanlı olan önce; dijital türlerin hepsini kapsar. */
const MAX_CATEGORIES = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface GameTile {
  readonly value: string;
  readonly name: string;
  readonly imageUrl: string | null;
  readonly iconUrl: string | null;
  /** Yayındaki ilan sayısı; arama motoru yanıt vermediyse `null`. */
  readonly count: number | null;
  /** İlanı olan türlerin adları, çok ilanlı olan önce ("E-Pin", "Oyun Hesabı"). */
  readonly categories: readonly string[];
  readonly isNew: boolean;
  readonly isPopular: boolean;
  /** Hesap satışı yasak (market ayarı): uygulama hesap türlerini göstermez. */
  readonly accountsBanned: boolean;
}

interface GameCount {
  readonly count: number;
  readonly categoryIds: readonly string[];
}

/**
 * Tüm Oyunlar sayfasının listesi (giydirme e1, ADR-0106). Oyunlar katalogdaki ortak seçenek
 * listesidir; sayılar aramanın kendi sorgusuyla sayılır, bu yüzden oyun sayfasındaki toplamla
 * aynıdır.
 */
@Injectable()
export class GamesService {
  private readonly logger = new Logger(GamesService.name);

  constructor(
    private readonly index: SearchIndexService,
    private readonly catalog: CatalogService,
    private readonly storage: StorageService,
  ) {}

  async list(market: Market, locale: Locale): Promise<GameTile[]> {
    const { ads, digital, games: rules } = getMarketConfig(market);
    const [root] = await this.catalog.idsByKeys(market, [ads.digitalRoot]);
    if (!root) return [];
    const [options, children] = await Promise.all([
      this.catalog.optionShowcase(market, locale, root, GAME),
      this.catalog.children(market, locale, root),
    ]);
    const counts = await this.counts(market, root, options.length);
    const countOf = (value: string) => counts?.get(value)?.count ?? 0;
    // Eşitlikte kataloğun sırası (çok arananlar başta) geçerlidir; panelden eklenen oyun ilk
    // katalogdakilerin arkasındadır.
    const popular = new Set(
      options
        .filter((o) => o.value !== OTHER)
        .toSorted(
          (a, b) =>
            countOf(b.value) - countOf(a.value) || Number(!!a.addedAt) - Number(!!b.addedAt),
        )
        .slice(0, rules.popularCount)
        .map((o) => o.value),
    );
    const names = new Map(children.map((c) => [c.id, c.name]));
    const newSince = Date.now() - rules.newDays * DAY_MS;
    return options.map(({ value, name, imageKey, addedAt }) => ({
      value,
      name,
      ...catalogImageUrls(this.storage, imageKey),
      count: counts ? countOf(value) : null,
      categories: (counts?.get(value)?.categoryIds ?? []).flatMap((id) => names.get(id) ?? []),
      isNew: addedAt instanceof Date && addedAt.getTime() >= newSince,
      isPopular: popular.has(value),
      accountsBanned: digital.accountBannedGames.includes(value),
    }));
  }

  /** Oyun başına ilan sayısı. Sayı yardımcıdır: arama motoru yanıt vermezse oyunlar yine gelir. */
  private async counts(
    market: Market,
    root: string,
    size: number,
  ): Promise<ReadonlyMap<string, GameCount> | null> {
    try {
      const response = await this.index.client.search({
        index: this.index.alias(market),
        query: matchingAll({
          params: { category: root, attributes: {} },
          text: null,
          placeId: null,
          origin: null,
          attributes: [],
          childCategories: [],
        }),
        aggs: {
          games: {
            // Arşivlenmiş oyunlar da dizinde olabilir: pay bırakılır.
            terms: { field: `attrs.${attrField(GAME, 'SELECT')!}`, size: size + 100 },
            aggs: { categories: { terms: { field: 'categoryId', size: MAX_CATEGORIES } } },
          },
        },
        size: 0,
      });
      const { buckets } = (response.aggregations?.games ?? { buckets: [] }) as {
        buckets: {
          key: string;
          doc_count: number;
          categories: { buckets: { key: string }[] };
        }[];
      };
      return new Map(
        buckets.map((b) => [
          b.key,
          { count: b.doc_count, categoryIds: b.categories.buckets.map((c) => c.key) },
        ]),
      );
    } catch (error) {
      this.logger.warn(`Oyun sayıları (${market}) okunamadı: ${(error as Error).message}`);
      return null;
    }
  }
}
