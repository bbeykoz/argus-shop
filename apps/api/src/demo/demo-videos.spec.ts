import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { MemoryStorage } from '../../test/memory-storage.js';
import type { PlannedPhoto } from './demo-photos.js';
import { slideshowArgs, videoListings, writeDemoVideos } from './demo-videos.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'argus-demo-videos-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const photo = (file = 'a.jpg'): PlannedPhoto => ({ file, crop: 0 });

it('ilanlar kategorilere dağıtılır; tek fotoğraflı ilan atlanır', () => {
  const listing = (id: string, categoryKey: string) => ({ id, categoryKey });
  const listings = [
    listing('a1', 'vehicles.cars'),
    listing('a2', 'vehicles.cars'),
    listing('b1', 'fashion.shoes.women'),
    listing('c1', 'realEstate.sale'),
  ];
  const plan = new Map([
    ['a1', [photo(), photo()]],
    ['a2', [photo(), photo()]],
    ['b1', [photo(), photo()]],
    ['c1', [photo()]],
  ]);
  expect(videoListings(listings, plan)).toEqual(['a1', 'b1', 'a2']);
  expect(videoListings(listings, plan, 2)).toEqual(['a1', 'b1']);
});

it('videosu olmayan ilana yazar; sondakiler onay bekler ve özel kalır', async () => {
  const file = join(dir, 'a.jpg');
  await sharp({ create: { width: 900, height: 600, channels: 3, background: '#345' } })
    .jpeg()
    .toFile(file);
  const ids = ['l1', 'l2', 'l3', 'l4'];
  const plan = new Map(ids.map((id) => [id, [photo(file), photo(file)]]));
  const create = vi.fn(async (_args: { data: Record<string, unknown> }) => ({}));
  const db = {
    listing: {
      findMany: vi.fn(async () => [
        { id: 'l1', video: { id: 'v' } },
        ...['l2', 'l3', 'l4'].map((id) => ({ id, video: null })),
      ]),
    },
    listingVideo: { create },
  };
  const storage = new MemoryStorage();
  const render = vi.fn(async (_photos: readonly string[], output: string) => {
    await writeFile(output, 'video');
  });
  await expect(
    writeDemoVideos(db as never, storage as never, 'TR', ids, plan, render),
  ).resolves.toBe(3);
  expect(create.mock.calls.map(([{ data }]) => [data.listingId, data.status, data.frames])).toEqual(
    [
      ['l2', 'READY', 0],
      ['l3', 'PENDING_REVIEW', 2],
      ['l4', 'PENDING_REVIEW', 2],
    ],
  );
  const open = [...storage.objects.keys()].filter((key) => key.startsWith('public/'));
  expect(open).toHaveLength(2);
  expect(open.every((key) => key.startsWith('public/listings/tr/l2/'))).toBe(true);
});

it('ffmpeg: her fotoğraf üç saniye, sırayla birleşir', () => {
  const args = slideshowArgs(['a.jpg', 'b.jpg'], 'o.mp4');
  const filter = args[args.indexOf('-filter_complex') + 1]!;
  expect(filter).toContain('d=75:s=1280x720:fps=25');
  expect(filter).toContain('[v0][v1]concat=n=2:v=1:a=0');
  expect(args.at(-1)).toBe('o.mp4');
});
