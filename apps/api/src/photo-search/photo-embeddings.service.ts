import type { Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseRouter } from '../infra/database-router.js';
import { variantKey } from '../listings/listing-photos.js';
import { StorageService } from '../storage/storage.service.js';
import { ImageEmbedder } from './image-embedder.js';
import { PhotoUnreadable } from './photo-vector.js';

/** Özet orta boydan çıkarılır: modelin girdisinden büyük, okuması hızlı. */
const SOURCE_SIZE = 800;
const MAX_SOURCE_BYTES = 5 * 1024 * 1024;

/** İlan fotoğrafının görsel özetini hesaplar ve saklar (kuyruk işçisi çağırır, ADR-0124). */
@Injectable()
export class PhotoEmbeddings {
  private readonly logger = new Logger(PhotoEmbeddings.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly storage: StorageService,
    private readonly embedder: ImageEmbedder,
  ) {}

  async process(market: Market, photoId: string): Promise<'stored' | 'unreadable' | 'skipped'> {
    const db = this.databases.db(market);
    const photo = await db.listingPhoto.findUnique({
      where: { id: photoId },
      select: { status: true, publicKey: true, embedding: true },
    });
    if (photo?.status !== 'READY' || !photo.publicKey || photo.embedding) return 'skipped';
    const image = await this.storage.get(
      variantKey(photo.publicKey, SOURCE_SIZE),
      MAX_SOURCE_BYTES,
    );
    let embedding = new Uint8Array(0);
    try {
      embedding = await this.embedder.embed(image);
    } catch (error) {
      if (!(error instanceof PhotoUnreadable)) throw error;
      this.logger.warn(`Fotoğraf özeti çıkarılamadı (${photoId})`);
    }
    // Veritabanı tetikleyicisi ilanı arama sırasına ekler; yeni belge özetle yazılır.
    await db.listingPhoto.updateMany({ where: { id: photoId }, data: { embedding } });
    return embedding.length > 0 ? 'stored' : 'unreadable';
  }
}
