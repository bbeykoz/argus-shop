import { randomUUID } from 'node:crypto';
import { getMarketConfig } from '@argus/config';
import type { Locale, Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { UUID } from '../catalog/catalog.service.js';
import { AppException } from '../common/app.exception.js';
import {
  ImageRejected,
  MESSAGE_PHOTO_SIZES,
  processMessageImage,
  type ProcessedMessageImage,
} from '../listings/image-processor.js';
import { assertPhotoFile, PHOTO_CACHE_CONTROL, variantKey } from '../listings/listing-photos.js';
import { ModerationRulesService } from '../moderation/moderation-rules.service.js';
import { OcrService } from '../moderation/ocr.service.js';
import { hasBlockingContact, photoTextFlags } from '../moderation/photo-text.js';
import { StorageService } from '../storage/storage.service.js';

/** Yüklenen dosyanın geçici yeri: sipariş başına, kayıtta silinir. */
export const reviewUploadPrefix = (market: Market, orderId: string) =>
  `uploads/reviews/${market.toLowerCase()}/${orderId}/`;

/** Herkese açık dosyaların ortak anahtarı (boyut ve uzantı eklenir). */
export const reviewPhotoKey = (market: Market, orderId: string, photoId: string) =>
  `public/reviews/${market.toLowerCase()}/${orderId}/${photoId}`;

/** Fotoğrafın depodaki bütün dosyaları (silme için). */
export const reviewPhotoFiles = (publicKey: string): string[] =>
  MESSAGE_PHOTO_SIZES.map((size) => variantKey(publicKey, size));

export interface ReviewPhotoData {
  readonly id: string;
  readonly publicKey: string;
  readonly width: number;
  readonly height: number;
  /** Fotoğraftaki yazının moderatöre düşürdüğü nedenler. */
  readonly flags: string[];
}

export interface PreparedPhotos {
  /** Yorumun yeni fotoğraf sırası: kalan ve eklenenler. */
  readonly photos: readonly ReviewPhotoData[];
  readonly added: readonly ReviewPhotoData[];
  readonly removed: readonly ReviewPhotoData[];
}

const missing = () =>
  new AppException('listing.errors.photoMissing', HttpStatus.UNPROCESSABLE_ENTITY, {
    fields: [{ field: 'photos', code: 'invalid_value' }],
  });

/**
 * Yorum fotoğrafları (ADR-0137). Yükleme imzalı adresle yapılır; yorum kaydedilirken görsel
 * işlenir (yön, konum bilgisinin silinmesi, iki WebP boyutu) ve herkese açık önege yazılır.
 * Fotoğraftaki yazı ilan fotoğrafıyla aynı kuraldan geçer: telefon, IBAN ve e-posta reddedilir,
 * şüpheli ifade yorumu moderatör onayına bırakır.
 */
@Injectable()
export class ReviewPhotosService {
  private readonly logger = new Logger(ReviewPhotosService.name);

  constructor(
    private readonly storage: StorageService,
    private readonly ocr: OcrService,
    private readonly rules: ModerationRulesService,
  ) {}

  createUpload(market: Market, orderId: string, contentType: string, size: number) {
    assertPhotoFile(this.maxBytes(market), contentType, size);
    return this.storage.createUpload(
      `${reviewUploadPrefix(market, orderId)}${randomUUID()}`,
      contentType,
      size,
    );
  }

  /**
   * İstenen sırayı hazırlar. `wanted`: kalan fotoğrafın kimliği ya da yeni yüklemenin anahtarı.
   * Bütün görseller denetlenmeden hiçbir dosya yazılmaz: biri reddedilirse öbür yüklemeler durur.
   */
  async prepare(
    market: Market,
    locale: Locale,
    orderId: string,
    wanted: readonly string[],
    current: readonly ReviewPhotoData[] = [],
  ): Promise<PreparedPhotos> {
    const { photosMax } = getMarketConfig(market).reviews;
    const refs = [...new Set(wanted)];
    if (refs.length > photosMax) {
      throw new AppException('review.errors.tooManyPhotos', HttpStatus.BAD_REQUEST, {
        values: { max: photosMax },
        fields: [{ field: 'photos', code: 'too_big' }],
      });
    }
    const byId = new Map(current.map((photo) => [photo.id, photo]));
    const added: { photo: ReviewPhotoData; image: ProcessedMessageImage; upload: string }[] = [];
    const photos: ReviewPhotoData[] = [];
    for (const ref of refs) {
      const kept = byId.get(ref);
      if (kept) {
        photos.push(kept);
        continue;
      }
      const { image, flags } = await this.read(market, locale, orderId, ref);
      const id = randomUUID();
      const photo: ReviewPhotoData = {
        id,
        publicKey: reviewPhotoKey(market, orderId, id),
        width: image.width,
        height: image.height,
        flags,
      };
      added.push({ photo, image, upload: ref });
      photos.push(photo);
    }
    await Promise.all(
      added.flatMap(({ photo, image }) =>
        image.variants.map((variant) =>
          this.storage.put(
            variantKey(photo.publicKey, variant.size),
            variant.body,
            'image/webp',
            PHOTO_CACHE_CONTROL,
          ),
        ),
      ),
    );
    await this.deleteKeys(added.map(({ upload }) => upload));
    return {
      photos,
      added: added.map(({ photo }) => photo),
      removed: current.filter((photo) => !refs.includes(photo.id)),
    };
  }

  /** Fotoğrafların dosyalarını siler; hata işlemi bozmaz, yalnızca loglanır. */
  remove(photos: readonly Pick<ReviewPhotoData, 'publicKey'>[]): Promise<void> {
    return this.deleteKeys(photos.flatMap((photo) => reviewPhotoFiles(photo.publicKey)));
  }

  view(photo: Pick<ReviewPhotoData, 'id' | 'publicKey' | 'width' | 'height'>) {
    const [thumb, full] = reviewPhotoFiles(photo.publicKey).map((key) =>
      this.storage.publicUrl(key),
    ) as [string, string];
    return { id: photo.id, thumb, full, width: photo.width, height: photo.height };
  }

  private async read(market: Market, locale: Locale, orderId: string, key: string) {
    const prefix = reviewUploadPrefix(market, orderId);
    if (!key.startsWith(prefix) || !UUID.test(key.slice(prefix.length))) throw missing();
    const object = await this.storage.head(key);
    if (!object) throw missing();
    const maxBytes = this.maxBytes(market);
    assertPhotoFile(maxBytes, object.contentType, object.size);
    const input = await this.storage.get(key, maxBytes);
    let image: ProcessedMessageImage;
    try {
      image = await processMessageImage(input);
    } catch (error) {
      if (!(error instanceof ImageRejected)) throw error;
      await this.deleteKeys([key]);
      throw new AppException('review.errors.photoInvalid', HttpStatus.UNPROCESSABLE_ENTITY, {
        fields: [{ field: 'photos', code: 'invalid_value' }],
      });
    }
    const text = this.ocr.enabled ? await this.ocr.read(image.variants.at(-1)!.body) : null;
    if (!text) return { image, flags: [] };
    if (hasBlockingContact(text)) {
      await this.deleteKeys([key]);
      throw new AppException('review.errors.photoContact', HttpStatus.BAD_REQUEST, {
        fields: [{ field: 'photos', code: 'contact_info' }],
      });
    }
    return { image, flags: photoTextFlags(text, locale, await this.rules.ruleSet(market)) };
  }

  private maxBytes(market: Market): number {
    return getMarketConfig(market).listing.photos.maxBytes;
  }

  private async deleteKeys(keys: readonly string[]): Promise<void> {
    for (const key of keys) {
      await this.storage
        .delete(key)
        .catch((error: unknown) =>
          this.logger.error(`Dosya silinemedi (${key}): ${String(error)}`),
        );
    }
  }
}
