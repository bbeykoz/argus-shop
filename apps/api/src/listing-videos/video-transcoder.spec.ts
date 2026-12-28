import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testEnv } from '../test-env.js';
import {
  frameArgs,
  parseProbe,
  probeArgs,
  transcodeArgs,
  VideoTranscoder,
} from './video-transcoder.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'argus-transcoder-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** ffmpeg ve ffprobe yerine küçük betikler: gerçek süreç açılır, çıktıyı test belirler. */
async function fake(probes: object[], ffmpeg = '') {
  const script = async (name: string, body: string) => {
    const path = join(dir, name);
    await writeFile(path, `#!${process.execPath}\nconst fs = require('fs');\n${body}`);
    await chmod(path, 0o755);
    return path;
  };
  const log = join(dir, 'calls.log');
  const ffprobe = await script(
    'ffprobe.cjs',
    `const probes = ${JSON.stringify(probes)};
     const n = fs.existsSync(${JSON.stringify(`${log}.n`)}) ? 1 : 0;
     fs.writeFileSync(${JSON.stringify(`${log}.n`)}, '1');
     process.stdout.write(JSON.stringify(probes[Math.min(n, probes.length - 1)]));`,
  );
  const ffmpegPath = await script(
    'ffmpeg.cjs',
    `const args = process.argv.slice(2);
     fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify(args) + '\\n');
     ${ffmpeg}
     const out = args.at(-1);
     if (out.includes('%02d')) {
       for (const i of ['02', '01']) fs.writeFileSync(out.replace('%02d', i), 'kare ' + i);
     } else fs.writeFileSync(out, 'video');`,
  );
  const transcoder = new VideoTranscoder(
    testEnv({ FFMPEG_PATH: ffmpegPath, FFPROBE_PATH: ffprobe }),
  );
  const run = () => transcoder.run(join(dir, 'input'), dir, 'mov', { maxSeconds: 60, frames: 6 });
  return { transcoder, run, log };
}

const probe = (width: number, height: number, duration?: string) => ({
  streams: [{ width, height }],
  format: { ...(duration ? { duration } : {}) },
});

describe('VideoTranscoder', () => {
  it('dönüştürür, kareleri sırayla verir; ölçü ve süre çıktıdan okunur', async () => {
    const { transcoder, run, log } = await fake([
      probe(3840, 2160, '12.4'),
      probe(1280, 720, '12.4'),
    ]);
    const result = await run();
    expect(result).toMatchObject({ width: 1280, height: 720, durationMs: 12_400 });
    expect(result.frames.map((path) => path.slice(-6))).toEqual(['01.jpg', '02.jpg']);
    expect(Buffer.from(await transcoder.readFrame(result.frames[0]!)).toString()).toBe('kare 01');
    const calls = (await readFile(log, 'utf8')).trim().split('\n');
    expect(calls).toHaveLength(2);
  });

  it('uzun, çok büyük ve görüntüsüz dosya dönüştürülmeden reddedilir', async () => {
    await expect((await fake([probe(1280, 720, '61')])).run()).rejects.toMatchObject({
      reason: 'too_long',
    });
    await expect((await fake([probe(7680, 4320, '5')])).run()).rejects.toMatchObject({
      reason: 'too_many_pixels',
    });
    await expect((await fake([{ streams: [] }])).run()).rejects.toMatchObject({
      reason: 'unreadable',
    });
  });

  it('süresi yazılmamış kayıtta sınır çıktıda denetlenir', async () => {
    const { run } = await fake([probe(640, 480), probe(640, 480, '61')]);
    await expect(run()).rejects.toMatchObject({ reason: 'too_long' });
  });

  it('ffmpeg hatası dosyanın hatasıdır; program yoksa kurulum hatası olarak yükselir', async () => {
    const { run } = await fake(
      [probe(640, 480, '5')],
      `process.stderr.write('Invalid data'); process.exit(1);`,
    );
    await expect(run()).rejects.toMatchObject({
      reason: 'unreadable',
      message: expect.stringContaining('Invalid data'),
    });
    const missing = new VideoTranscoder(testEnv({ FFPROBE_PATH: join(dir, 'yok') }));
    await expect(
      missing.run(join(dir, 'input'), dir, 'mov', { maxSeconds: 60, frames: 6 }),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });
});

describe('komutlar', () => {
  it('yalnızca yerel dosya okunur, biçimi sunucu seçer, meta veri atılır', () => {
    const args = transcodeArgs('in', 'out.mp4', 'matroska', 60);
    const value = (name: string) => args[args.indexOf(name) + 1];
    expect(value('-protocol_whitelist')).toBe('file');
    expect(args.indexOf('-f')).toBeLessThan(args.indexOf('-i'));
    expect(value('-f')).toBe('matroska');
    expect(value('-map_metadata')).toBe('-1');
    expect(value('-map_chapters')).toBe('-1');
    expect(value('-t')).toBe('61');
    expect(value('-movflags')).toBe('+faststart');
    expect(args.at(-1)).toBe('out.mp4');
    expect(probeArgs('in', 'mov')).toEqual(expect.arrayContaining(['-protocol_whitelist', 'mov']));
    expect(frameArgs('v.mp4', 'f-%02d.jpg', 12, 6)).toContain('fps=6/12.000');
    expect(frameArgs('v.mp4', 'f-%02d.jpg', 0, 6)).toContain('fps=6/0.100');
  });

  it('bozuk ffprobe çıktısı okunamayan dosyadır', () => {
    expect(() => parseProbe('{')).toThrow('unreadable');
    expect(parseProbe(JSON.stringify(probe(10, 20, 'N/A')))).toEqual({
      width: 10,
      height: 20,
      seconds: null,
    });
  });
});
