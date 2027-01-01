import { getMarketConfig, sellerLevel, skinExterior, type SellerLevel } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { catalogImageUrls } from '../catalog/catalog-images.service.js';
import { CatalogService } from '../catalog/catalog.service.js';
import {
  DeliveryStatsService,
  type DeliveryTarget,
  type DeliveryTime,
} from '../digital/delivery-stats.service.js';
import { digitalDeliveryOf } from '../digital/digital-codes.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { reviewStats } from '../reviews/review-rules.js';
import { StorageService } from '../storage/storage.service.js';
import { StoreStatsService } from '../users/store-stats.service.js';
import type { CardSource } from './search-query.js';

/** Oyun kartındaki ek bilgiler; dijital olmayan ilanda yoktur. */
export interface DigitalCardFacts {
  readonly deliveryTime: DeliveryTime;
  /** İlanın oyunu ya da platformu; fotoğrafsız ilanda kapağın yerine afişi çizilir. */
  readonly game: {
    readonly value: string;
    readonly name: string;
    readonly imageUrl: string | null;
  } | null;
  /** CS2 skininin dış görünüm kısaltması ve aşınma değeri (ADR-0150); yazılmamışsa alan yok. */
  readonly skin?: { readonly code: string; readonly wear: number | null };
  /** Türün adı ("E-Pin", "Oyun Hesabı"). */
  readonly category: string | null;
  /**
   * Satıcının görünen adı, puanı (ilan sayfasındakiyle aynı kural: az yorumda puan null),
   * tamamlanan satışı ve seviyesi.
   */
  readonly seller: {
    readonly name: string;
    readonly rating: number | null;
    readonly reviewCount: number;
    readonly sales: number;
    readonly level: SellerLevel | null;
  } | null;
}

/** Arama sonucundaki dijital ilanların teslim süresi ve satıcısı (giydirme e2, ADR-0107). */
@Injectable()
export class DigitalCardsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly deliveries: DeliveryStatsService,
    private readonly catalog: CatalogService,
    private readonly storage: StorageService,
    private readonly stats: StoreStatsService,
  ) {}

  async forHits(
    market: Market,
    locale: Locale,
    hits: readonly CardSource[],
  ): Promise<ReadonlyMap<string, DigitalCardFacts>> {
    const targets = hits.flatMap((hit): DeliveryTarget[] => {
      const delivery = digitalDeliveryOf(hit.listingType ?? '', {
        deliveryType: hit.attrs?.k_deliveryType,
      });
      const { id, sellerId, categoryId } = hit;
      return delivery ? [{ id, sellerId, categoryId, delivery }] : [];
    });
    if (targets.length === 0) return new Map();
    const gameOf = new Map(
      hits.flatMap((hit) => {
        const value = hit.attrs?.k_game;
        return typeof value === 'string' ? [[hit.id, value] as const] : [];
      }),
    );
    const skinOf = new Map(
      hits.flatMap((hit) => {
        const exterior = skinExterior(hit.attrs?.k_skinExterior);
        const wear = hit.attrs?.n_skinFloat;
        return exterior
          ? [
              [
                hit.id,
                { code: exterior.code, wear: typeof wear === 'number' ? wear : null },
              ] as const,
            ]
          : [];
      }),
    );
    const [times, sellers, games, categories] = await Promise.all([
      this.deliveries.forListings(market, targets),
      this.sellers(market, [...new Set(targets.map((t) => t.sellerId))]),
      this.games(market, locale, [...new Set(gameOf.values())]),
      this.catalog.categoryNames(
        market,
        locale,
        targets.map((t) => t.categoryId),
      ),
    ]);
    return new Map(
      targets.map((t) => [
        t.id,
        {
          deliveryTime: times.get(t.id)!,
          game: games.get(gameOf.get(t.id) ?? '') ?? null,
          ...(skinOf.has(t.id) ? { skin: skinOf.get(t.id)! } : {}),
          category: categories.get(t.categoryId) ?? null,
          seller: sellers.get(t.sellerId) ?? null,
        },
      ]),
    );
  }

  private async games(market: Market, locale: Locale, values: readonly string[]) {
    if (values.length === 0) return new Map<string, NonNullable<DigitalCardFacts['game']>>();
    const [labels, options] = await Promise.all([
      this.catalog.optionLabels(market, locale, new Map([['game', values]])),
      this.databases.db(market).attributeOption.findMany({
        where: { value: { in: [...values] }, attribute: { key: 'game' }, imageKey: { not: null } },
        select: { value: true, imageKey: true },
      }),
    ]);
    const images = new Map(options.map((o) => [o.value, o.imageKey]));
    return new Map(
      [...(labels.get('game') ?? [])].map(([value, name]) => [
        value,
        { value, name, imageUrl: catalogImageUrls(this.storage, images.get(value)).imageUrl },
      ]),
    );
  }

  private async sellers(market: Market, ids: readonly string[]) {
    const db = this.databases.db(market);
    const [profiles, groups, records] = await Promise.all([
      db.profile.findMany({
        where: { userId: { in: [...ids] } },
        select: { userId: true, displayName: true },
      }),
      db.review.groupBy({
        by: ['sellerId', 'rating'],
        where: { sellerId: { in: [...ids] }, status: 'PUBLISHED' },
        _count: { _all: true },
      }),
      Promise.all(
        ids.map(async (id) => [id, await this.stats.forSeller(market, id)] as const),
      ).then((entries) => new Map(entries)),
    ]);
    const { reviews: rules, sellerLevels } = getMarketConfig(market);
    return new Map(
      profiles.map(({ userId, displayName }) => {
        const stats = reviewStats(
          groups
            .filter((g) => g.sellerId === userId)
            .map((g) => ({ rating: g.rating, count: g._count._all })),
          rules,
        );
        const record = records.get(userId)!;
        return [
          userId,
          {
            name: displayName,
            rating: stats.average,
            reviewCount: stats.count,
            sales: record.totalSales,
            level: sellerLevel({ ...record, rating: stats.average }, sellerLevels),
          },
        ] as const;
      }),
    );
  }
}
