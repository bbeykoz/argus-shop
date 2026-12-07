import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import { DatabaseRouter } from '../infra/database-router.js';
import { StorageService } from '../storage/storage.service.js';
import { ImageRejected, processImage } from './image-processor.js';
import {
  PHOTO_CACHE_CONTROL,
  photoFiles,
  publicKeyFor,
  variantKey,
  type PhotoRow,
} from './listing-photos.js';

/**
 * Fotoğraf işleme (kuyruk işçisi çağırır). Orijinali okur, işler, herkese açık boyutları yazar ve
 * orijinali siler. Görsel reddedilirse yeniden denenmez; depo hatası BullMQ ile yeniden denenir.
 */
@Injectable()
export class PhotoProcessor {
  private readonly logger = new Logger(PhotoProcessor.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly storage: StorageService,
  ) {}

  async process(market: Market, photoId: string): Promise<'ready' | 'rejected' | 'skipped'> {
    const db = this.databases.db(market);
    const photo = (await db.listingPhoto.findUnique({ where: { id: photoId } })) as PhotoRow | null;
    if (!photo || photo.status !== 'PROCESSING' || !photo.uploadKey) return 'skipped';

    const maxBytes = getMarketConfig(market).listing.photos.maxBytes;
    const input = await this.storage.get(photo.uploadKey, maxBytes);
    let result;
    try {
      result = await processImage(input);
    } catch (error) {
      if (!(error instanceof ImageRejected)) throw error;
      await this.fail(market, photo, error.reason);
      return 'rejected';
    }

    const publicKey = publicKeyFor(market, photo.listingId, photo.id);
    for (const variant of result.variants) {
      await this.storage.put(
        variantKey(publicKey, variant.size),
        variant.body,
        'image/webp',
        PHOTO_CACHE_CONTROL,
      );
    }
    const { count } = await db.listingPhoto.updateMany({
      where: { id: photo.id, status: 'PROCESSING' },
      data: {
        status: 'READY',
        publicKey,
        uploadKey: null,
        width: result.width,
        height: result.height,
        dHash: result.dHash,
      },
    });
    // İşlem sürerken fotoğraf (veya ilan) silindiyse yazılan dosyalar da silinir.
    await this.removeFiles(
      count === 0 ? photoFiles({ uploadKey: photo.uploadKey, publicKey }) : [photo.uploadKey],
    );
    return count === 0 ? 'skipped' : 'ready';
  }

  /** Bütün denemeler bitince (depo hatası sürüyorsa) fotoğraf işlenemedi olarak işaretlenir. */
  async markFailed(market: Market, photoId: string): Promise<void> {
    const photo = (await this.databases
      .db(market)
      .listingPhoto.findUnique({ where: { id: photoId } })) as PhotoRow | null;
    if (photo?.status === 'PROCESSING') await this.fail(market, photo, 'processing_error');
  }

  private async fail(market: Market, photo: PhotoRow, reason: string) {
    await this.databases.db(market).listingPhoto.updateMany({
      where: { id: photo.id, status: 'PROCESSING' },
      data: { status: 'FAILED', failReason: reason, uploadKey: null },
    });
    await this.removeFiles(photo.uploadKey ? [photo.uploadKey] : []);
  }

  /** Dosya silme en iyi çaba: hata işi bozmaz, yalnızca loglanır. */
  async removeFiles(keys: readonly string[]): Promise<void> {
    for (const key of keys) {
      await this.storage
        .delete(key)
        .catch((error: unknown) =>
          this.logger.error(`Dosya silinemedi (${key}): ${String(error)}`),
        );
    }
  }
}
