import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import type { TranscodedVideo, VideoTranscoder } from '../src/listing-videos/video-transcoder.js';

/** MP4 ve WebM dosyalarının ilk baytları; içeriği sahte dönüştürücü okumaz. */
export const MP4 = Buffer.concat([
  Buffer.from([0, 0, 0, 24]),
  Buffer.from('ftypisom'),
  Buffer.alloc(64),
]);
export const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(64)]);

/** ffmpeg yerine: iki kare ve küçük bir "video" dosyası yazar. */
export class FakeTranscoder {
  readonly containers: string[] = [];
  error: Error | null = null;

  async run(_input: string, dir: string, container: string): Promise<TranscodedVideo> {
    this.containers.push(container);
    if (this.error) throw this.error;
    const path = join(dir, 'video.mp4');
    await writeFile(path, 'islenmis video');
    const frames = [join(dir, 'frame-01.jpg'), join(dir, 'frame-02.jpg')];
    for (const [i, frame] of frames.entries()) {
      await writeFile(
        frame,
        await sharp({
          create: { width: 1280, height: 720, channels: 3, background: i ? '#8a6' : '#222' },
        })
          .jpeg()
          .toBuffer(),
      );
    }
    return { path, frames, width: 1280, height: 720, durationMs: 12_400 };
  }

  async readFrame(path: string): Promise<Uint8Array> {
    return new Uint8Array(await sharp(path).jpeg().toBuffer());
  }

  asTranscoder(): VideoTranscoder {
    return this as unknown as VideoTranscoder;
  }
}
