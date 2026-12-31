import { errors } from '@elastic/elasticsearch';
import {
  getMarketConfig,
  PRICE_COMPARISONS,
  priceVerdict,
  type PriceComparison,
  type PriceScope,
  type PriceScopeId,
  type PriceVerdict,
} from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import { CatalogService } from '../catalog/catalog.service.js';
import { PlacesService } from '../places/places.service.js';
import {
  buildPeerQuery,
  comparedValue,
  peerValues,
  quantile,
  roundRough,
  type PricedDocument,
} from './price-insight.js';
import { attrField } from './search-document.js';
import { SearchIndexService } from './search-index.service.js';

interface Amount {
  readonly amountMinor: number;
  readonly currency: string;
}

export interface PriceInsight {
  readonly verdict: PriceVerdict;
  /** `AREA`: tutarlar metrekare fiyatıdır. */
  readonly basis: 'TOTAL' | 'AREA';
  readonly value: Amount;
  /** Benzer ilanların ortancası ve ortadaki yarısının uçları (yuvarlanmış). */
  readonly median: Amount;
  readonly low: Amount;
  readonly high: Amount;
  /** Ortancadan fark (baz puan; eksi: daha ucuz). */
  readonly differenceBasisPoints: number;
  /** Sayılan benzer ilan. */
  readonly count: number;
  readonly scope: PriceScopeId;
  /** Kapsamın yeri (ilçe ya da il adı); araçta null. */
  readonly place: string | null;
}

/** İlanı olmayan bir aracın ya da evin tahmini değeri (Garajım, ADR-0141): toplam tutarlar. */
export interface ValueEstimate {
  readonly medianMinor: number;
  readonly lowMinor: number;
  readonly highMinor: number;
  readonly count: number;
  readonly scope: PriceScopeId;
}

/**
 * İlan fiyatının benzer yayındaki ilanlarla karşılaştırması (rakip 1, ADR-0118). Yardımcı bilgidir:
 * arama motoru yanıt vermezse ya da yeterli benzer ilan yoksa gösterge çıkmaz, ilan sayfası
 * etkilenmez.
 */
@Injectable()
export class PriceInsightService {
  private readonly logger = new Logger(PriceInsightService.name);

  constructor(
    private readonly index: SearchIndexService,
    private readonly catalog: CatalogService,
    private readonly places: PlacesService,
  ) {}

  async forListing(
    market: Market,
    locale: Locale,
    id: string,
  ): Promise<{ readonly insight: PriceInsight | null }> {
    if (!getMarketConfig(market).priceInsight.enabled) return { insight: null };
    try {
      return { insight: await this.compute(market, locale, id) };
    } catch (error) {
      this.logger.warn(`Fiyat göstergesi (${market}) hesaplanamadı: ${(error as Error).message}`);
      return { insight: null };
    }
  }

  private async compute(market: Market, locale: Locale, id: string): Promise<PriceInsight | null> {
    const config = getMarketConfig(market).priceInsight;
    const listing = await this.document(market, id);
    if (!listing) return null;
    const key = (await this.catalog.categoryKeys(market, listing.categoryId)).at(-1) ?? '';
    const comparison = PRICE_COMPARISONS[key];
    if (!comparison) return null;
    const own = comparedValue(listing, comparison.basis);
    if (own === null) return null;
    const peers = await this.peers(market, listing, comparison);
    if (!peers) return null;
    const { values, scope } = peers;
    const median = quantile(values, 0.5);
    const differenceBasisPoints = Math.round(((own - median) / median) * 10_000);
    const amount = (minor: number): Amount => ({
      amountMinor: roundRough(minor),
      currency: listing.currency,
    });
    const placeId = scope.place && listing.placePath[scope.place === 'city' ? 0 : 1];
    return {
      verdict: priceVerdict(differenceBasisPoints, config),
      basis: comparison.basis,
      value: amount(own),
      median: amount(median),
      low: amount(quantile(values, 0.25)),
      high: amount(quantile(values, 0.75)),
      differenceBasisPoints,
      count: values.length,
      scope: scope.id,
      place: placeId ? ((await this.places.shortName(market, locale, placeId))[0] ?? null) : null,
    };
  }

  /**
   * Alanları verilen aracın ya da evin değeri: aynı kapsamlar, aynı en az ilan sayısı. Yeterli
   * benzer ilan yoksa ya da arama motoru yanıt vermezse null.
   */
  async estimate(
    market: Market,
    input: {
      readonly categoryId: string;
      readonly attributes: Readonly<Record<string, unknown>>;
      readonly placeId: string | null;
    },
  ): Promise<ValueEstimate | null> {
    if (!getMarketConfig(market).priceInsight.enabled) return null;
    try {
      const key = (await this.catalog.categoryKeys(market, input.categoryId)).at(-1) ?? '';
      const comparison = PRICE_COMPARISONS[key];
      if (!comparison) return null;
      const [{ attributes: defs }, place] = await Promise.all([
        this.catalog.effectiveSchema(market, input.categoryId),
        input.placeId ? this.places.lineage(market, input.placeId) : [],
      ]);
      const attrs: Record<string, number | string> = {};
      for (const { key: name, type } of defs) {
        const value = input.attributes[name];
        const field = attrField(name, type);
        if (field && (typeof value === 'number' || typeof value === 'string')) attrs[field] = value;
      }
      const { area } = input.attributes;
      const size = comparison.basis === 'TOTAL' ? 1 : typeof area === 'number' ? area : 0;
      if (size <= 0) return null;
      const peers = await this.peers(
        market,
        {
          id: '',
          sellerId: '',
          priceMinor: null,
          categoryId: input.categoryId,
          currency: getMarketConfig(market).currency,
          attrs,
          placePath: place.map((row) => row.id),
        },
        comparison,
      );
      if (!peers) return null;
      const at = (share: number) => roundRough(quantile(peers.values, share) * size);
      return {
        medianMinor: at(0.5),
        lowMinor: at(0.25),
        highMinor: at(0.75),
        count: peers.values.length,
        scope: peers.scope.id,
      };
    } catch (error) {
      this.logger.warn(`Değer tahmini (${market}) hesaplanamadı: ${(error as Error).message}`);
      return null;
    }
  }

  /** Yeterli ilanı olan en dar kapsam ve benzer ilanların sıralı değerleri. */
  private async peers(
    market: Market,
    listing: PricedDocument,
    comparison: PriceComparison,
  ): Promise<{ readonly values: readonly number[]; readonly scope: PriceScope } | null> {
    const config = getMarketConfig(market).priceInsight;
    const found = await Promise.all(
      comparison.scopes.map(async (scope) => {
        const query = buildPeerQuery(listing, scope);
        if (!query) return [];
        const response = await this.index.client.search<PricedDocument>({
          index: this.index.alias(market),
          ...query,
        });
        return peerValues(
          response.hits.hits.flatMap((hit) => (hit._source ? [hit._source] : [])),
          comparison.basis,
          config.maxPerSeller,
        );
      }),
    );
    const at = found.findIndex((values) => values.length >= config.minSample);
    if (at < 0) return null;
    return { values: found[at]!, scope: comparison.scopes[at]! };
  }

  /** Dizinde yalnızca yayındaki ilanlar vardır: satılmış ya da taslak ilanda gösterge çıkmaz. */
  private async document(market: Market, id: string): Promise<PricedDocument | null> {
    try {
      const response = await this.index.client.get<PricedDocument>({
        index: this.index.alias(market),
        id,
        _source_includes: [
          'id',
          'categoryId',
          'currency',
          'attrs',
          'placePath',
          'priceMinor',
          'sellerId',
        ],
      });
      return response._source ?? null;
    } catch (error) {
      if (error instanceof errors.ResponseError && error.statusCode === 404) return null;
      throw error;
    }
  }
}
