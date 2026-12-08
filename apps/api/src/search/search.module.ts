import { Module } from '@nestjs/common';
import { PlacesModule } from '../places/places.module.js';
import { SearchIndexService } from './search-index.service.js';
import { SearchIndexer } from './search-indexer.service.js';
import { SearchSourceLoader } from './search-source.js';

/** Arama dizini: Elasticsearch, outbox senkronu, yeniden dizinleme (ADR-0019). */
@Module({
  imports: [PlacesModule],
  providers: [SearchIndexService, SearchSourceLoader, SearchIndexer],
  exports: [SearchIndexService, SearchIndexer],
})
export class SearchModule {}
