import type { OwnListingVideo } from './listing-api';

/** Seçicide gösterilen ve kabul edilen türler (API `VIDEO_CONTENT_TYPES` ile aynı). */
export const VIDEO_ACCEPT = 'video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm';

const BY_EXTENSION: Readonly<Record<string, string>> = {
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
};

/** Yüklemede bildirilecek tür; tarayıcı türü boş bırakırsa uzantıdan. Desteklenmiyorsa null. */
export function videoType(file: Pick<File, 'name' | 'type'>): string | null {
  const type = file.type.split(';')[0]!.trim().toLowerCase();
  if (Object.values(BY_EXTENSION).includes(type)) return type;
  if (type) return null;
  return BY_EXTENSION[file.name.split('.').pop()?.toLowerCase() ?? ''] ?? null;
}

/** Oynatma süresi: `0:07`, `1:00`. */
export function videoLength(durationMs: number): string {
  const seconds = Math.max(1, Math.round(durationMs / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Yeni video yüklenebilir mi: video yok, işlenemedi veya reddedildi. */
export const canUploadVideo = (video: OwnListingVideo | null): boolean =>
  !video || video.status === 'FAILED' || video.status === 'REJECTED';

export type GallerySlide<Photo, Video> =
  | { readonly kind: 'photo'; readonly photo: Photo; readonly number: number }
  | { readonly kind: 'video'; readonly video: Video };

/** Galeri sırası: önce kapak fotoğrafı (sayfa hızı ondan ölçülür), hemen ardından video. */
export function gallerySlides<Photo, Video>(
  photos: readonly Photo[],
  video: Video | null | undefined,
): GallerySlide<Photo, Video>[] {
  const slides: GallerySlide<Photo, Video>[] = photos.map((photo, i) => ({
    kind: 'photo',
    photo,
    number: i + 1,
  }));
  if (video) slides.splice(Math.min(1, slides.length), 0, { kind: 'video', video });
  return slides;
}
