import type { Market } from '@argus/types';
import type { ListingVideo } from '../generated/prisma/client.js';
import { PHOTO_CACHE_CONTROL } from '../listings/listing-photos.js';
import type { StorageService } from '../storage/storage.service.js';

/** Yüklemede kabul edilen türler (dosya biçimi işlenirken baytlardan ayrıca doğrulanır). */
export const VIDEO_CONTENT_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;
/** İşlenmiş dosyalar değişmez: fotoğrafla aynı uzun önbellek. */
export const VIDEO_CACHE_CONTROL = PHOTO_CACHE_CONTROL;
/** Moderatörün gördüğü kare sayısı. */
export const VIDEO_FRAMES = 6;
/** Onaydan önceki dosyaların süreli adresi. */
const PRIVATE_LINK_SECONDS = 15 * 60;

/** Özel yükleme öneki: yalnızca bu ilan için, işlenince silinir. */
export const videoUploadPrefix = (market: Market, listingId: string) =>
  `uploads/listing-videos/${market.toLowerCase()}/${listingId}/`;

type VideoRef = Pick<ListingVideo, 'id' | 'listingId'>;

/** Onaydan önce dosyalar özel önektedir; yalnızca satıcı ve moderatör süreli adresle görür. */
export const privateVideoKeys = (market: Market, video: VideoRef) => {
  const base = `listing-videos/${market.toLowerCase()}/${video.listingId}/${video.id}`;
  return {
    video: `${base}/video.mp4`,
    poster: `${base}/poster.webp`,
    frame: (index: number) => `${base}/frame-${index}.webp`,
  };
};

export const publicVideoKeys = (market: Market, video: VideoRef) => {
  const base = `public/listings/${market.toLowerCase()}/${video.listingId}/${video.id}`;
  return { video: `${base}-video.mp4`, poster: `${base}-poster.webp` };
};

/** Videonun depoda olabilecek tüm dosyaları (silme için; olmayan dosya hata vermez). */
export function videoFiles(
  market: Market,
  video: VideoRef & Pick<ListingVideo, 'uploadKey' | 'frames'>,
): string[] {
  const own = privateVideoKeys(market, video);
  const open = publicVideoKeys(market, video);
  return [
    ...(video.uploadKey ? [video.uploadKey] : []),
    own.video,
    own.poster,
    ...Array.from({ length: video.frames }, (_, i) => own.frame(i)),
    open.video,
    open.poster,
  ];
}

export interface VideoView {
  readonly id: string;
  readonly url: string;
  readonly poster: string;
  readonly width: number;
  readonly height: number;
  readonly durationMs: number;
}

type Storage = Pick<StorageService, 'publicUrl' | 'createDownload'>;

const facts = (video: ListingVideo) => ({
  id: video.id,
  width: video.width!,
  height: video.height!,
  durationMs: video.durationMs!,
});

/** Onaylanmış videonun herkese açık görünümü; diğer durumlarda null. */
export function publicVideoView(
  storage: Storage,
  market: Market,
  video: ListingVideo | null,
): VideoView | null {
  if (video?.status !== 'READY') return null;
  const keys = publicVideoKeys(market, video);
  return {
    ...facts(video),
    url: storage.publicUrl(keys.video),
    poster: storage.publicUrl(keys.poster),
  };
}

/** Satıcının görünümü: her durum, ret ve hata nedeni; onay bekleyende süreli adres. */
export async function ownVideoView(storage: Storage, market: Market, video: ListingVideo | null) {
  if (!video) return null;
  const keys = privateVideoKeys(market, video);
  const media =
    publicVideoView(storage, market, video) ??
    (video.status === 'PENDING_REVIEW'
      ? {
          ...facts(video),
          url: await storage.createDownload(keys.video, PRIVATE_LINK_SECONDS),
          poster: await storage.createDownload(keys.poster, PRIVATE_LINK_SECONDS),
        }
      : null);
  return {
    id: video.id,
    status: video.status,
    failReason: video.failReason,
    rejectCode: video.rejectCode,
    rejectNote: video.rejectNote,
    media,
  };
}

/** Moderatörün görünümü: satıcınınki ve videodan alınan kareler. */
export async function reviewVideoView(
  storage: Storage,
  market: Market,
  video: ListingVideo | null,
) {
  const view = await ownVideoView(storage, market, video);
  if (!view || !video) return null;
  const keys = privateVideoKeys(market, video);
  return {
    ...view,
    frames: await Promise.all(
      Array.from({ length: video.frames }, (_, i) =>
        storage.createDownload(keys.frame(i), PRIVATE_LINK_SECONDS),
      ),
    ),
  };
}
