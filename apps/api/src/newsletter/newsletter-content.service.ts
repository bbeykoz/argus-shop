import { getMarketConfig } from '@argus/config';
import type { Locale, Market, Money } from '@argus/types';
import { Injectable } from '@nestjs/common';
import { CouponsService, type couponView } from '../coupons/coupons.service.js';
import { SearchService } from '../search/search.service.js';

export interface NewsletterProduct {
  readonly id: string;
  readonly slug: string;
  readonly title: string;
  readonly price: Money;
  readonly previousPrice: Money | null;
  readonly cover: string | null;
  readonly store: string | null;
}

export interface NewsletterContent {
  readonly drops: readonly NewsletterProduct[];
  readonly popular: readonly NewsletterProduct[];
  readonly coupons: readonly ReturnType<typeof couponView>[];
}

export const itemCount = (content: NewsletterContent): number =>
  content.drops.length + content.popular.length + content.coupons.length;

type Card = Awaited<ReturnType<SearchService['search']>>['items'][number];

/** Bir e-postada en çok gösterilen kupon. */
const MAX_COUPONS = 3;

/**
 * Bültenin içeriği (rakip 3a, ADR-0122): fiyatı gerçekten düşen ve çok ilgi gören mağaza ürünleri,
 * Argus'un herkese açık kuponları. Sitedeki raflarla aynı aramadan gelir; herkese aynı içerik
 * gider, kişinin geçmişi kullanılmaz (profilleme yok).
 */
@Injectable()
export class NewsletterContentService {
  constructor(
    private readonly search: SearchService,
    private readonly coupons: CouponsService,
  ) {}

  async load(market: Market, locale: Locale, now = new Date()): Promise<NewsletterContent> {
    const { maxItems } = getMarketConfig(market).newsletter;
    const shelf = { store: true, photos: true, attributes: {} } as const;
    const [drops, popular, coupons] = await Promise.all([
      this.search.search(market, locale, {
        ...shelf,
        priceDrop: true,
        sort: 'popular',
        size: maxItems,
      }),
      // Fiyatı düşenlerle çakışanlar eleneceği için iki katı istenir.
      this.search.search(market, locale, { ...shelf, sort: 'popular', size: maxItems * 2 }),
      this.coupons.platform(market, MAX_COUPONS, now),
    ]);
    const dropped = drops.items.flatMap(product);
    const seen = new Set(dropped.map(({ id }) => id));
    return {
      drops: dropped,
      popular: popular.items
        .flatMap(product)
        .filter(({ id }) => !seen.has(id))
        .slice(0, maxItems),
      coupons,
    };
  }
}

function product(card: Card): NewsletterProduct[] {
  if (!card.price) return [];
  const previous = 'previousPrice' in card ? card.previousPrice : null;
  return [
    {
      id: card.id,
      slug: card.slug,
      title: card.title,
      price: card.price as Money,
      previousPrice: (previous as Money | null | undefined) ?? null,
      cover: card.cover,
      store: card.store?.name ?? null,
    },
  ];
}
