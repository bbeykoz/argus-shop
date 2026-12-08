import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { SearchModule } from '../search/search.module.js';
import { SavedSearchDigestQueue } from './saved-search-digest.queue.js';
import { SavedSearchDigestService } from './saved-search-digest.service.js';
import { SavedSearchesController } from './saved-searches.controller.js';
import { SavedSearchesService } from './saved-searches.service.js';

@Module({
  imports: [CatalogModule, SearchModule],
  controllers: [SavedSearchesController],
  providers: [SavedSearchesService, SavedSearchDigestService, SavedSearchDigestQueue],
  exports: [SavedSearchDigestService],
})
export class SavedSearchesModule {}
