import type { Market } from '@argus/types';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import type { StorageService } from '../storage/storage.service.js';
import { PHOTO_SIZES } from './image-processor.js';

/** Yüklemede kabul edilen türler (dosya biçimi işlenirken baytlardan ayrıca doğrulanır). */
export const PHOTO_CONTENT_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export type PhotoContentType = (typeof PHOTO_CONTENT_TYPES)[number];
/** İşlenmiş dosyalar değişmez (her fotoğrafın kendi anahtarı var): uzun önbellek. */
export const PHOTO_CACHE_CONTROL = 'public, max-age=31536000, immutable';

/** Yüklenecek ya da yüklenmiş dosyanın türü ve boyutu; uygun değilse 400. */
export function assertPhotoFile(maxBytes: number, contentType: string, size: number): void {
  if (!(PHOTO_CONTENT_TYPES as readonly string[]).includes(contentType)) {
    throw new AppException('listing.errors.photoTypeInvalid', HttpStatus.BAD_REQUEST, {
      fields: [{ field: 'contentType', code: 'invalid_value' }],
    });
  }
  if (size <= 0 || size > maxBytes) {
    throw new AppException('listing.errors.photoTooLarge', HttpStatus.BAD_REQUEST, {
      values: { max: Math.floor(maxBytes / (1024 * 1024)) },
      fields: [{ field: 'size', code: 'too_big' }],
    });
  }
}

export interface PhotoRow {
  readonly id: string;
  readonly listingId: string;
  readonly status: 'PROCESSING' | 'READY' | 'FAILED';
  readonly sortOrder: number;
  readonly uploadKey: string | null;
  readonly publicKey: string | null;
  readonly width: number | null;
  readonly height: number | null;
  readonly failReason: string | null;
}

/** Özel yükleme öneki: yalnızca bu ilan için, işlenince silinir. */
export const uploadPrefix = (market: Market, listingId: string) =>
  `uploads/listings/${market.toLowerCase()}/${listingId}/`;

/** Herkese açık dosyaların ortak öneki (boyut ve uzantı eklenir). */
export const publicKeyFor = (market: Market, listingId: string, photoId: string) =>
  `public/listings/${market.toLowerCase()}/${listingId}/${photoId}`;

export const variantKey = (publicKey: string, size: number) => `${publicKey}-${size}.webp`;

/** Fotoğrafın depodaki tüm dosyaları (silme için). */
export function photoFiles(photo: Pick<PhotoRow, 'uploadKey' | 'publicKey'>): string[] {
  return [
    ...(photo.uploadKey ? [photo.uploadKey] : []),
    ...(photo.publicKey ? PHOTO_SIZES.map((size) => variantKey(photo.publicKey!, size)) : []),
  ];
}

export interface PhotoView {
  readonly id: string;
  readonly thumb: string;
  readonly medium: string;
  readonly large: string;
  readonly width: number;
  readonly height: number;
}

/** Hazır fotoğrafın herkese açık adresleri. */
export function photoView(storage: Pick<StorageService, 'publicUrl'>, photo: PhotoRow): PhotoView {
  const [thumb, medium, large] = PHOTO_SIZES.map((size) =>
    storage.publicUrl(variantKey(photo.publicKey!, size)),
  ) as [string, string, string];
  return { id: photo.id, thumb, medium, large, width: photo.width!, height: photo.height! };
}

/** Sahibinin görünümü: işlenen ve işlenemeyen fotoğraflar da (durum ve nedenle). */
export function ownPhotoView(storage: Pick<StorageService, 'publicUrl'>, photo: PhotoRow) {
  return photo.status === 'READY'
    ? { ...photoView(storage, photo), status: photo.status, failReason: null }
    : { id: photo.id, status: photo.status, failReason: photo.failReason };
}
