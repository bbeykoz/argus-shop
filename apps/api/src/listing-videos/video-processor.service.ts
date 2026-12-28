import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { Injectable, Logger } from '@nestjs/common';
import sharp from 'sharp';
import { videoMatches } from '../disputes/dispute-evidence.js';
import type { ListingVideo } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { findContacts } from '../moderation/contact.js';
import { OcrService } from '../moderation/ocr.service.js';
import { StorageService } from '../storage/storage.service.js';
import {
  privateVideoKeys,
  VIDEO_CACHE_CONTROL,
  VIDEO_CONTENT_TYPES,
  VIDEO_FRAMES,
  videoFiles,
} from './listing-video.js';
import { VideoTranscoder, VideoUnusable } from './video-transcoder.js';

/** Karede bulunursa videoyu reddettiren bilgiler (fotoğrafla aynı kural). */
const BLOCKING_CONTACTS = new Set(['phone', 'iban', 'email']);
const POSTER_WIDTH = 1280;
const FRAME_WIDTH = 480;

/**
 * Video işleme (kuyruk işçisi çağırır, rakip 3b, ADR-0123): 720p'ye çevirir, konum ve cihaz
 * bilgisini atar, kareleri çıkarır ve videoyu onaya gönderir. Dosyalar onaya kadar özeldir.
 */
@Injectable()
export class VideoProcessor {
  private readonly logger = new Logger(VideoProcessor.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly storage: StorageService,
    private readonly transcoder: VideoTranscoder,
    private readonly ocr: OcrService,
  ) {}

  async process(market: Market, videoId: string): Promise<'review' | 'rejected' | 'skipped'> {
    const db = this.databases.db(market);
    const video = await db.listingVideo.findUnique({ where: { id: videoId } });
    if (!video || video.status !== 'PROCESSING' || !video.uploadKey) return 'skipped';
    const dir = await mkdtemp(join(tmpdir(), 'argus-video-'));
    try {
      return await this.convert(market, video, video.uploadKey, dir);
    } catch (error) {
      if (!(error instanceof VideoUnusable)) throw error;
      this.logger.warn(`${error.message} (${videoId})`);
      await this.fail(market, video, error.reason);
      return 'rejected';
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  private async convert(
    market: Market,
    video: ListingVideo,
    uploadKey: string,
    dir: string,
  ): Promise<'review' | 'rejected' | 'skipped'> {
    const { maxBytes, maxSeconds } = getMarketConfig(market).listing.video;
    const head = await this.storage.peek(uploadKey, 16);
    const type = VIDEO_CONTENT_TYPES.find((candidate) => videoMatches(candidate, head));
    if (!type) throw new VideoUnusable('unsupported_format');
    const input = join(dir, 'input');
    await this.storage.toFile(uploadKey, input, maxBytes);
    const result = await this.transcoder.run(
      input,
      dir,
      type === 'video/webm' ? 'matroska' : 'mov',
      { maxSeconds, frames: VIDEO_FRAMES },
    );

    const frames: Uint8Array[] = [];
    for (const path of result.frames) {
      const frame = await this.transcoder.readFrame(path);
      const text = await this.ocr.read(frame);
      if (text && findContacts(text).some((hit) => BLOCKING_CONTACTS.has(hit.kind))) {
        await this.fail(market, video, 'contact_info');
        return 'rejected';
      }
      frames.push(frame);
    }

    const keys = privateVideoKeys(market, video);
    const webp = (frame: Uint8Array, width: number) =>
      sharp(frame).resize({ width, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    await this.storage.fromFile(keys.video, result.path, 'video/mp4', VIDEO_CACHE_CONTROL);
    // İlk kare çoğu videoda karanlık veya bulanıktır: kapak ikinci karedir.
    await this.storage.put(
      keys.poster,
      await webp(frames[1] ?? frames[0]!, POSTER_WIDTH),
      'image/webp',
      VIDEO_CACHE_CONTROL,
    );
    for (const [index, frame] of frames.entries()) {
      await this.storage.put(keys.frame(index), await webp(frame, FRAME_WIDTH), 'image/webp');
    }
    const { count } = await this.databases.db(market).listingVideo.updateMany({
      where: { id: video.id, status: 'PROCESSING' },
      data: {
        status: 'PENDING_REVIEW',
        uploadKey: null,
        width: result.width,
        height: result.height,
        durationMs: result.durationMs,
        frames: frames.length,
      },
    });
    // İşlem sürerken video (veya ilan) silindiyse yazılan dosyalar da silinir.
    await this.removeFiles(
      count === 0 ? videoFiles(market, { ...video, frames: frames.length }) : [uploadKey],
    );
    return count === 0 ? 'skipped' : 'review';
  }

  /** Bütün denemeler bitince (depo hatası sürüyorsa) video işlenemedi olarak işaretlenir. */
  async markFailed(market: Market, videoId: string): Promise<void> {
    const video = await this.databases
      .db(market)
      .listingVideo.findUnique({ where: { id: videoId } });
    if (video?.status === 'PROCESSING') await this.fail(market, video, 'processing_error');
  }

  private async fail(market: Market, video: ListingVideo, reason: string) {
    await this.databases.db(market).listingVideo.updateMany({
      where: { id: video.id, status: 'PROCESSING' },
      data: { status: 'FAILED', failReason: reason, uploadKey: null },
    });
    await this.removeFiles(video.uploadKey ? [video.uploadKey] : []);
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
