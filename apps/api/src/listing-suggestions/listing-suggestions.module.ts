import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { ENV, type Env } from '../config/env.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { DevImageSuggester } from './dev-image-suggester.js';
import { ImageSuggester } from './image-suggester.js';
import { ListingSuggestionsController } from './listing-suggestions.controller.js';
import { ListingSuggestionsService } from './listing-suggestions.service.js';

/** `IMAGE_SUGGESTER` değeri → sağlayıcı. Gerçek sağlayıcı buraya eklenir. */
const SUGGESTERS: Record<Env['IMAGE_SUGGESTER'], (databases: DatabaseRouter) => ImageSuggester> = {
  dev: (databases) => new DevImageSuggester(databases),
};

@Module({
  imports: [CatalogModule],
  controllers: [ListingSuggestionsController],
  providers: [
    ListingSuggestionsService,
    {
      provide: ImageSuggester,
      inject: [ENV, DatabaseRouter],
      useFactory: (env: Env, databases: DatabaseRouter) =>
        SUGGESTERS[env.IMAGE_SUGGESTER](databases),
    },
  ],
})
export class ListingSuggestionsModule {}
