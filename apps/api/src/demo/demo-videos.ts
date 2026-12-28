import { execFile } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Market } from '@argus/types';
import sharp from 'sharp';
import { stableId } from '../catalog/seed/stable-id.js';
import type { Database } from '../infra/database-router.js';
import {
  privateVideoKeys,
  publicVideoKeys,
  VIDEO_CACHE_CONTROL,
} from '../listing-videos/listing-video.js';
import type { StorageService } from '../storage/storage.service.js';
import { readPhoto, type PlannedPhoto } from './demo-photos.js';

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 25;
const SECONDS_PER_PHOTO = 3;
/** Market başına örnek video; sondakiler panelde onay bekler. */
const VIDEOS = 12;
const WAITING = 2;

/** Fotoğraflardan yavaş yakınlaşan kısa bir video çizer. */
export type RenderVideo = (photos: readonly string[], output: string) => Promise<void>;

/** Kategoriler arasında dağılmış, en az iki fotoğrafı olan ilanlar; sıra hep aynıdır. */
export function videoListings(
  listings: readonly { readonly id: string; readonly categoryKey: string }[],
  plan: ReadonlyMap<string, readonly PlannedPhoto[]>,
  count = VIDEOS,
): string[] {
  const groups = new Map<string, string[]>();
  for (const { id, categoryKey } of listings) {
    if ((plan.get(id)?.length ?? 0) < 2) continue;
    const key = categoryKey.split('.').slice(0, 2).join('.');
    groups.set(key, [...(groups.get(key) ?? []), id]);
  }
  const picked: string[] = [];
  for (let turn = 0; picked.length < count; turn++) {
    const row = [...groups.values()].flatMap((ids) => ids[turn] ?? []);
    if (row.length === 0) break;
    picked.push(...row);
  }
  return picked.slice(0, count);
}

export const slideshowArgs = (photos: readonly string[], output: string): string[] => {
  const frames = SECONDS_PER_PHOTO * FPS;
  const scenes = photos.map(
    (_, i) =>
      `[${i}:v]zoompan=z='min(zoom+0.0015,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'` +
      `:d=${frames}:s=${WIDTH}x${HEIGHT}:fps=${FPS},setsar=1[v${i}]`,
  );
  const inputs = photos.map((_, i) => `[v${i}]`).join('');
  return [
    '-nostdin',
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    ...photos.flatMap((photo) => ['-i', photo]),
    '-filter_complex',
    `${scenes.join(';')};${inputs}concat=n=${photos.length}:v=1:a=0,format=yuv420p[out]`,
    '-map',
    '[out]',
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '26',
    '-threads',
    '2',
    '-movflags',
    '+faststart',
    output,
  ];
};

/* v8 ignore start -- gerçek ffmpeg: yalnızca deneme sunucusunda çalışır. */
export const renderWith =
  (ffmpeg: string): RenderVideo =>
  async (photos, output) => {
    await promisify(execFile)(ffmpeg, slideshowArgs(photos, output), { timeout: 180_000 });
  };
/* v8 ignore stop */

/**
 * Örnek ilanlara, kendi fotoğraflarından yapılmış videolar ekler (rakip 3b). Videosu olan ilana
 * dokunmaz. Eklenen video sayısını döner.
 */
export async function writeDemoVideos(
  db: Database,
  storage: Pick<StorageService, 'put' | 'fromFile'>,
  market: Market,
  listingIds: readonly string[],
  plan: ReadonlyMap<string, readonly PlannedPhoto[]>,
  render: RenderVideo,
): Promise<number> {
  const rows = await db.listing.findMany({
    where: { id: { in: [...listingIds] }, status: 'ACTIVE' },
    select: { id: true, video: { select: { id: true } } },
  });
  const missing = new Set(rows.filter((row) => !row.video).map((row) => row.id));
  let written = 0;
  for (const [index, listingId] of listingIds.entries()) {
    if (!missing.has(listingId)) continue;
    const waiting = index >= listingIds.length - WAITING;
    const dir = await mkdtemp(join(tmpdir(), 'argus-demo-video-'));
    try {
      const frames = await Promise.all(
        plan.get(listingId)!.map(async (photo) =>
          sharp(await readPhoto(photo))
            .rotate()
            .resize({ width: WIDTH, height: HEIGHT, fit: 'cover' })
            .jpeg({ quality: 90 })
            .toBuffer(),
        ),
      );
      const photos = await Promise.all(
        frames.map(async (frame, i) => {
          const path = join(dir, `${i}.jpg`);
          await writeFile(path, frame);
          return path;
        }),
      );
      const output = join(dir, 'video.mp4');
      await render(photos, output);
      const video = { id: stableId(`demo:video:${listingId}`), listingId };
      const own = privateVideoKeys(market, video);
      const keys = waiting ? own : publicVideoKeys(market, video);
      const webp = (frame: Uint8Array, width: number) =>
        sharp(frame).resize({ width }).webp({ quality: 78 }).toBuffer();
      await storage.fromFile(keys.video, output, 'video/mp4', VIDEO_CACHE_CONTROL);
      await storage.put(
        keys.poster,
        await webp(frames[0]!, WIDTH),
        'image/webp',
        VIDEO_CACHE_CONTROL,
      );
      if (waiting) {
        for (const [i, frame] of frames.entries()) {
          await storage.put(own.frame(i), await webp(frame, 480), 'image/webp');
        }
      }
      await db.listingVideo.create({
        data: {
          ...video,
          status: waiting ? 'PENDING_REVIEW' : 'READY',
          width: WIDTH,
          height: HEIGHT,
          durationMs: frames.length * SECONDS_PER_PHOTO * 1000,
          frames: waiting ? frames.length : 0,
        },
      });
      written++;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  return written;
}
