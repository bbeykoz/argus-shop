import { execFile } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';

/** Dosyanın kendisi uygun değil: yeniden denenmez, satıcıya nedeni gösterilir. */
export class VideoUnusable extends Error {
  constructor(
    readonly reason: 'unsupported_format' | 'unreadable' | 'too_long' | 'too_many_pixels',
    detail = '',
  ) {
    super(`Video uygun değil: ${reason} ${detail}`.trim());
    this.name = 'VideoUnusable';
  }
}

/** ffmpeg'in dosyayı okuyacağı biçim. Dosyanın kendisi seçemez (ör. ağdan okuyan listeler). */
export type VideoContainer = 'mov' | 'matroska';

export interface TranscodedVideo {
  readonly path: string;
  /** JPEG kare dosyaları, videodaki sırayla. */
  readonly frames: readonly string[];
  readonly width: number;
  readonly height: number;
  readonly durationMs: number;
}

/** Kısa kenar (720p); küçük video büyütülmez. */
const SHORT_SIDE = 720;
const MAX_FPS = 30;
/** Girdinin en uzun kenarı: 4K geçer, daha büyüğü belleği zorlar. */
const MAX_INPUT_SIDE = 4096;
/** Kayıt programları süreyi birkaç kare fazla yazar. */
const TOLERANCE_SECONDS = 0.5;
const PROBE_TIMEOUT_MS = 20_000;
const TRANSCODE_TIMEOUT_MS = 5 * 60_000;
const THREADS = '2';

/** Yalnızca yerel dosya: hazırlanmış bir video sunucuya ağ isteği yaptıramaz. */
const LOCAL_ONLY = ['-protocol_whitelist', 'file'];

export const probeArgs = (path: string, container: VideoContainer) => [
  '-v',
  'error',
  ...LOCAL_ONLY,
  '-f',
  container,
  '-select_streams',
  'v:0',
  '-show_entries',
  'stream=width,height:format=duration',
  '-of',
  'json',
  path,
];

/**
 * 720p H.264 + AAC. Konum, cihaz ve bölüm bilgisi (`-map_metadata -1`) ile veri izleri atılır;
 * `faststart` oynatmayı dosya bitmeden başlatır. `-t` süresiz dosyada da işi sınırlar.
 */
export const transcodeArgs = (
  input: string,
  output: string,
  container: VideoContainer,
  maxSeconds: number,
) => [
  '-nostdin',
  '-hide_banner',
  '-loglevel',
  'error',
  '-y',
  ...LOCAL_ONLY,
  '-threads',
  THREADS,
  '-f',
  container,
  '-i',
  input,
  '-map',
  '0:v:0',
  '-map',
  '0:a:0?',
  '-map_metadata',
  '-1',
  '-map_chapters',
  '-1',
  '-sn',
  '-dn',
  '-t',
  String(maxSeconds + 1),
  '-vf',
  [
    `scale='if(gt(iw,ih),-2,trunc(min(${SHORT_SIDE},iw)/2)*2)':'if(gt(iw,ih),trunc(min(${SHORT_SIDE},ih)/2)*2,-2)'`,
    'setsar=1',
    'format=yuv420p',
  ].join(','),
  '-fpsmax',
  String(MAX_FPS),
  '-c:v',
  'libx264',
  '-preset',
  'veryfast',
  '-crf',
  '26',
  '-maxrate',
  '2500k',
  '-bufsize',
  '5000k',
  '-threads',
  THREADS,
  '-c:a',
  'aac',
  '-b:a',
  '96k',
  '-ac',
  '2',
  '-movflags',
  '+faststart',
  output,
];

export const frameArgs = (input: string, pattern: string, seconds: number, count: number) => [
  '-nostdin',
  '-hide_banner',
  '-loglevel',
  'error',
  '-y',
  ...LOCAL_ONLY,
  '-i',
  input,
  '-an',
  '-vf',
  `fps=${count}/${Math.max(seconds, 0.1).toFixed(3)}`,
  '-frames:v',
  String(count),
  '-q:v',
  '3',
  pattern,
];

interface Probe {
  readonly width: number;
  readonly height: number;
  /** Tarayıcıda kaydedilen WebM'de süre yazılı olmayabilir. */
  readonly seconds: number | null;
}

export function parseProbe(json: string): Probe {
  let data: {
    streams?: { width?: number; height?: number }[];
    format?: { duration?: string };
  };
  try {
    data = JSON.parse(json) as typeof data;
  } catch {
    throw new VideoUnusable('unreadable');
  }
  const stream = data.streams?.[0];
  if (!stream?.width || !stream.height) throw new VideoUnusable('unreadable', 'görüntü izi yok');
  const seconds = Number(data.format?.duration);
  return {
    width: stream.width,
    height: stream.height,
    seconds: Number.isFinite(seconds) && seconds > 0 ? seconds : null,
  };
}

/**
 * Videoyu 720p'ye çevirir ve karelerini çıkarır (rakip 3b, ADR-0123). ffmpeg ayrı süreçtir:
 * bozuk dosya API'yi düşürmez, süre sınırını aşan iş öldürülür.
 */
@Injectable()
export class VideoTranscoder {
  constructor(@Inject(ENV) private readonly env: Env) {}

  async run(
    input: string,
    dir: string,
    container: VideoContainer,
    limits: { readonly maxSeconds: number; readonly frames: number },
  ): Promise<TranscodedVideo> {
    const source = await this.probe(input, container);
    if (Math.max(source.width, source.height) > MAX_INPUT_SIDE) {
      throw new VideoUnusable('too_many_pixels');
    }
    const tooLong = (seconds: number | null) =>
      seconds !== null && seconds > limits.maxSeconds + TOLERANCE_SECONDS;
    if (tooLong(source.seconds)) throw new VideoUnusable('too_long');

    const path = join(dir, 'video.mp4');
    await this.exec(
      this.env.FFMPEG_PATH,
      transcodeArgs(input, path, container, limits.maxSeconds),
      TRANSCODE_TIMEOUT_MS,
    );
    const result = await this.probe(path, 'mov');
    if (tooLong(result.seconds)) throw new VideoUnusable('too_long');
    const seconds = result.seconds ?? 0;
    await this.exec(
      this.env.FFMPEG_PATH,
      frameArgs(path, join(dir, 'frame-%02d.jpg'), seconds, limits.frames),
      PROBE_TIMEOUT_MS * 2,
    );
    const frames = (await readdir(dir))
      .filter((name) => /^frame-\d+\.jpg$/.test(name))
      .sort()
      .map((name) => join(dir, name));
    if (frames.length === 0) throw new VideoUnusable('unreadable', 'kare yok');
    return {
      path,
      frames,
      width: result.width,
      height: result.height,
      durationMs: Math.round(seconds * 1000),
    };
  }

  readFrame(path: string): Promise<Uint8Array> {
    return readFile(path);
  }

  private async probe(path: string, container: VideoContainer): Promise<Probe> {
    return parseProbe(
      await this.exec(this.env.FFPROBE_PATH, probeArgs(path, container), PROBE_TIMEOUT_MS),
    );
  }

  private exec(command: string, args: readonly string[], timeout: number): Promise<string> {
    return new Promise((resolve, reject) => {
      execFile(
        command,
        [...args],
        { timeout, killSignal: 'SIGKILL', maxBuffer: 1024 * 1024 },
        (error, stdout, stderr) => {
          if (!error) return resolve(stdout);
          // Program yoksa kurulum hatasıdır; satıcının dosyası suçlanmaz.
          if (error.code === 'ENOENT') return reject(error);
          reject(new VideoUnusable('unreadable', stderr.trim().slice(0, 300)));
        },
      );
    });
  }
}
