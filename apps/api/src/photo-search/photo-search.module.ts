import { Module } from '@nestjs/common';
import { EmbeddingQueue } from './embedding.queue.js';
import { ImageEmbedder } from './image-embedder.js';
import { PhotoEmbeddings } from './photo-embeddings.service.js';
import { PhotoSearchController } from './photo-search.controller.js';
import { PhotoSearchService } from './photo-search.service.js';

/** Fotoğrafla arama (rakip 3c, ADR-0124): görsel özet, kuyruğu ve arama kimliği. */
@Module({
  controllers: [PhotoSearchController],
  providers: [ImageEmbedder, PhotoEmbeddings, EmbeddingQueue, PhotoSearchService],
  exports: [EmbeddingQueue, PhotoSearchService],
})
export class PhotoSearchModule {}
