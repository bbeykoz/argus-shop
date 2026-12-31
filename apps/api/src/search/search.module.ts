import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { DeliveryStatsService } from '../digital/delivery-stats.service.js';
import { PhotoSearchModule } from '../photo-search/photo-search.module.js';
import { PlacesModule } from '../places/places.module.js';
import { StoreSignalsService } from '../stores/store-signals.service.js';
import { StoreStatsService } from '../users/store-stats.service.js';
import { DigitalCardsService } from './digital-cards.service.js';
import { GamesController } from './games.controller.js';
import { GamesService } from './games.service.js';
import { PriceInsightService } from './price-insight.service.js';
import { SearchIndexService } from './search-index.service.js';
import { SearchIndexer } from './search-indexer.service.js';
import { SearchSourceLoader } from './search-source.js';
import { SearchController } from './search.controller.js';
import { SearchService } from './search.service.js';
import { SitemapController } from './sitemap.controller.js';
import { SitemapService } from './sitemap.service.js';

/**
 * Arama: Elasticsearch dizini, outbox senkronu, yeniden dizinleme (ADR-0019) ve herkese açık
 * arama uç noktaları (ADR-0020), site haritası kaynağı (ADR-0022).
 */
@Module({
  imports: [CatalogModule, PlacesModule, PhotoSearchModule],
  controllers: [SearchController, GamesController, SitemapController],
  providers: [
    SearchIndexService,
    SearchSourceLoader,
    SearchIndexer,
    SearchService,
    PriceInsightService,
    GamesService,
    SitemapService,
    StoreSignalsService,
    StoreStatsService,
    DeliveryStatsService,
    DigitalCardsService,
  ],
  exports: [
    PriceInsightService,
    SearchIndexService,
    SearchIndexer,
    SearchService,
    StoreSignalsService,
  ],
})
export class SearchModule {}
