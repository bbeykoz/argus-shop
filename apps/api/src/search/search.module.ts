import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { PlacesModule } from '../places/places.module.js';
import { SearchIndexService } from './search-index.service.js';
import { SearchIndexer } from './search-indexer.service.js';
import { SearchSourceLoader } from './search-source.js';
import { SearchController } from './search.controller.js';
import { SearchService } from './search.service.js';

/**
 * Arama: Elasticsearch dizini, outbox senkronu, yeniden dizinleme (ADR-0019) ve herkese açık
 * arama uç noktaları (ADR-0020).
 */
@Module({
  imports: [CatalogModule, PlacesModule],
  controllers: [SearchController],
  providers: [SearchIndexService, SearchSourceLoader, SearchIndexer, SearchService],
  exports: [SearchIndexService, SearchIndexer, SearchService],
})
export class SearchModule {}
