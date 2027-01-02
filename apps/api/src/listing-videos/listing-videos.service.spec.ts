import sharp from 'sharp';
import { applyMarketOverrides } from '@argus/config';
import { seededCatalog } from '../../test/catalog-helpers.js';
import { OTHER_ID, USER_ID, authFor, meta, rejection } from '../../test/kyc-helpers.js';
import { MemoryStorage } from '../../test/memory-storage.js';
import { fakeOcr } from '../../test/moderation-helpers.js';
import { FakeTranscoder, MP4, WEBM } from '../../test/video-helpers.js';
import type { RedisService } from '../infra/redis.service.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import type { StorageService } from '../storage/storage.service.js';
import { ListingVideosService } from './listing-videos.service.js';
import { VideoProcessor } from './video-processor.service.js';
import { VideoUnusable } from './video-transcoder.js';
import type { VideoQueue } from './video.queue.js';

const ME = authFor('TR');
const MISSING = '0193a5b2-7c1e-7f00-8a00-000000000000';

async function setup(status = 'ACTIVE') {
  const { dbs, databases, audit } = await seededCatalog();
  const storage = new MemoryStorage();
  const ocr = fakeOcr();
  const transcoder = new FakeTranscoder();
  const processor = new VideoProcessor(
    databases,
    storage as unknown as StorageService,
    transcoder.asTranscoder(),
    ocr as never,
  );
  const queue = { enqueue: vi.fn(async () => undefined) };
  const counter = { incr: vi.fn(async () => 1), expire: vi.fn(async () => 1) };
  const redis = { ready: vi.fn(async () => counter) };
  const notifySafely = vi.fn(async (_to: unknown, _notice: unknown) => undefined);
  const service = new ListingVideosService(
    databases,
    redis as unknown as RedisService,
    storage as unknown as StorageService,
    processor,
    queue as unknown as VideoQueue,
    audit,
    { notifySafely } as unknown as NotificationsService,
  );
  const cars = (await dbs.TR.category.findUnique({ where: { key: 'vehicles.cars' } })) as {
    id: string;
  };
  const listing = (await dbs.TR.listing.create({
    data: {
      sellerId: USER_ID,
      categoryId: cars.id,
      status,
      title: 'Renault Clio',
      description: '',
      originalLocale: 'tr',
      currency: 'TRY',
    },
  })) as { id: string };
  const upload = async (body: Uint8Array = MP4, contentType = 'video/mp4') => {
    const ticket = await service.createUpload(ME, listing.id, contentType, body.length);
    storage.upload(ticket.key, body, contentType);
    const { video } = await service.register(ME, listing.id, ticket.key);
    return video!;
  };
  const row = async () =>
    (await dbs.TR.listingVideo.findUnique({ where: { listingId: listing.id } })) as Record<
      string,
      unknown
    > | null;
  return {
    dbs,
    storage,
    ocr,
    transcoder,
    processor,
    queue,
    counter,
    redis,
    notifySafely,
    service,
    listing,
    upload,
    row,
  };
}

afterEach(() => applyMarketOverrides('TR', {}));

describe('yükleme ve işleme', () => {
  it('video işlenir, orijinal silinir, dosyalar onaya kadar özeldir', async () => {
    const { service, storage, processor, queue, listing, upload, row } = await setup();
    const video = await upload();
    expect(video).toMatchObject({ status: 'PROCESSING', media: null });
    expect(queue.enqueue).toHaveBeenCalledWith('TR', video.id);
    await expect(processor.process('TR', video.id)).resolves.toBe('review');
    expect(await row()).toMatchObject({
      status: 'PENDING_REVIEW',
      uploadKey: null,
      width: 1280,
      height: 720,
      durationMs: 12_400,
      frames: 2,
    });
    const keys = [...storage.objects.keys()];
    expect(keys.filter((key) => key.startsWith('uploads/'))).toEqual([]);
    expect(keys.filter((key) => key.startsWith('public/'))).toEqual([]);
    const base = `listing-videos/tr/${listing.id}/${video.id}`;
    expect(keys.sort()).toEqual([
      `${base}/frame-0.webp`,
      `${base}/frame-1.webp`,
      `${base}/poster.webp`,
      `${base}/video.mp4`,
    ]);
    // Kapak ikinci kareden: ilk kare çoğu videoda karanlıktır.
    const { dominant } = await sharp(storage.binaries.get(`${base}/poster.webp`)).stats();
    expect(dominant.g).toBeGreaterThan(100);
    const own = await service.view(ME, listing.id);
    expect(own.video?.media?.url).toBe(`http://storage.test/${base}/video.mp4?expires=900`);
    // İş yeniden denense de bir şey değişmez.
    await expect(processor.process('TR', video.id)).resolves.toBe('skipped');
    await expect(processor.process('TR', MISSING)).resolves.toBe('skipped');
  });

  it('tür baytlardan okunur; video olmayan ve uygun olmayan dosya FAILED', async () => {
    const { processor, storage, transcoder, upload, row } = await setup();
    const text = await upload(Buffer.from('bu bir video değil, düz yazı'));
    await expect(processor.process('TR', text.id)).resolves.toBe('rejected');
    expect(await row()).toMatchObject({ status: 'FAILED', failReason: 'unsupported_format' });
    expect(storage.objects.size).toBe(0);

    // Başarısız videonun yerine yenisi doğrudan yüklenir.
    const webm = await upload(WEBM, 'video/webm');
    transcoder.error = new VideoUnusable('too_long');
    await expect(processor.process('TR', webm.id)).resolves.toBe('rejected');
    expect(transcoder.containers).toEqual(['matroska']);
    expect(await row()).toMatchObject({ id: webm.id, status: 'FAILED', failReason: 'too_long' });
  });

  it('karede iletişim bilgisi varsa onaya gitmez', async () => {
    const { ocr, processor, upload, row } = await setup();
    ocr.text = 'Ara: 0532 123 45 67';
    await expect(processor.process('TR', (await upload()).id)).resolves.toBe('rejected');
    expect(await row()).toMatchObject({ status: 'FAILED', failReason: 'contact_info' });
  });

  it('depo hatası yeniden denenir; denemeler bitince FAILED', async () => {
    const { processor, storage, upload, row } = await setup();
    const video = await upload();
    storage.toFile = () => Promise.reject(new Error('s3 down'));
    await expect(processor.process('TR', video.id)).rejects.toThrow('s3 down');
    expect(await row()).toMatchObject({ status: 'PROCESSING' });
    await processor.markFailed('TR', video.id);
    expect(await row()).toMatchObject({ status: 'FAILED', failReason: 'processing_error' });
    await processor.markFailed('TR', MISSING);
  });

  it('işlenirken silinen videonun dosyaları kalmaz; silme hatası işi bozmaz', async () => {
    const { processor, service, storage, listing, transcoder, upload, row } = await setup();
    const video = await upload();
    const run = transcoder.run.bind(transcoder);
    transcoder.run = async (...args) => {
      await service.remove(ME, listing.id);
      return run(...args);
    };
    storage.peek = async () => MP4.subarray(0, 16);
    storage.toFile = async () => undefined;
    await expect(processor.process('TR', video.id)).resolves.toBe('skipped');
    expect(await row()).toBeNull();
    expect(storage.objects.size).toBe(0);
    storage.delete = () => Promise.reject(new Error('s3 down'));
    await expect(processor.removeFiles(['a'])).resolves.toBeUndefined();
  });
});

describe('sınırlar', () => {
  it('boyut, tür, günlük sınır ve kapalı ayar', async () => {
    const { service, listing, counter, redis } = await setup();
    const create = (type: string, size: number) =>
      rejection(service.createUpload(ME, listing.id, type, size));
    expect(await create('video/mp4', 50 * 1024 * 1024 + 1)).toMatchObject({
      key: 'listing.errors.videoTooLarge',
      status: 400,
    });
    expect((await create('video/avi', 10)).key).toBe('listing.errors.videoTypeInvalid');
    await expect(
      service.createUpload(ME, listing.id, 'video/mp4', 50 * 1024 * 1024),
    ).resolves.toMatchObject({ key: expect.stringContaining('uploads/listing-videos/tr/') });
    expect(counter.expire).toHaveBeenCalledOnce();
    counter.incr.mockResolvedValueOnce(11);
    expect((await create('video/mp4', 10)).key).toBe('listing.errors.videoDailyLimit');
    redis.ready.mockRejectedValueOnce(new Error('down'));
    expect((await create('video/mp4', 10)).key).toBe('common.errors.unavailable');
    applyMarketOverrides('TR', { listing: { video: { enabled: false } } });
    expect((await create('video/mp4', 10)).key).toBe('listing.errors.videoDisabled');
  });

  it('yalnızca kendi ilanı ve kendi yüklediği dosya; ikinci video için önce silinir', async () => {
    const { service, storage, listing, upload } = await setup();
    const other = { ...ME, userId: OTHER_ID };
    expect((await rejection(service.view(other, listing.id))).key).toBe('listing.errors.notFound');
    expect((await rejection(service.view(ME, 'x'))).key).toBe('listing.errors.notFound');
    expect((await rejection(service.remove(ME, listing.id))).key).toBe(
      'listing.errors.videoNotFound',
    );
    const prefix = `uploads/listing-videos/tr/${listing.id}/`;
    for (const key of ['uploads/listings/tr/x/y', `${prefix}../x`, `${prefix}${MISSING}`]) {
      expect((await rejection(service.register(ME, listing.id, key))).key).toBe(
        'listing.errors.videoMissing',
      );
    }
    await upload();
    expect((await rejection(upload())).key).toBe('listing.errors.videoExists');
    storage.upload(`${prefix}${MISSING}`, MP4, 'video/mp4');
    expect((await rejection(service.register(ME, listing.id, `${prefix}${MISSING}`))).key).toBe(
      'listing.errors.videoExists',
    );
    await service.remove(ME, listing.id);
    expect((await service.view(ME, listing.id)).video).toBeNull();
  });

  it('satılmış ilana video eklenmez', async () => {
    const { upload } = await setup('SOLD');
    expect((await rejection(upload())).key).toBe('listing.errors.invalidTransition');
  });
});

describe('onay', () => {
  async function waiting() {
    const context = await setup();
    const video = await context.upload();
    await context.processor.process('TR', video.id);
    return { ...context, video };
  }

  it('onayda herkese açılır, özel kopya silinir; yayındaki video da kaldırılabilir', async () => {
    const { service, storage, listing, video, dbs, notifySafely } = await waiting();
    await service.approve('TR', video.id, ME, meta);
    const base = `public/listings/tr/${listing.id}/${video.id}`;
    const open = () => [...storage.objects.keys()].filter((key) => key.startsWith('public/'));
    expect(open().sort()).toEqual([`${base}-poster.webp`, `${base}-video.mp4`]);
    expect([...storage.objects.keys()].some((key) => key.endsWith('/video.mp4'))).toBe(false);
    expect((await service.view(ME, listing.id)).video).toMatchObject({
      status: 'READY',
      media: { url: `http://media.test/${base}-video.mp4`, durationMs: 12_400 },
    });
    expect((await rejection(service.approve('TR', video.id, ME, meta))).key).toBe(
      'listing.errors.invalidTransition',
    );
    await service.reject('TR', video.id, { code: 'MISLEADING' }, { ...ME, market: 'BG' }, meta);
    expect(open()).toEqual([]);
    expect((await service.view(ME, listing.id)).video).toMatchObject({
      status: 'REJECTED',
      rejectCode: 'MISLEADING',
      media: null,
    });
    const actions = (await dbs.TR.auditLog.findMany()) as { action: string }[];
    expect(actions.map((entry) => entry.action)).toEqual(
      expect.arrayContaining(['listing.video_approved', 'listing.video_rejected']),
    );
    // İki karar da ilan sahibine bildirilir.
    const owner = { market: 'TR', userId: USER_ID };
    const data = expect.objectContaining({ listingId: listing.id, listingTitle: 'Renault Clio' });
    expect(notifySafely.mock.calls).toEqual([
      [owner, { type: 'listingVideoApproved', data }],
      [owner, { type: 'listingVideoRejected', data }],
    ]);
    expect(notifySafely.mock.calls[1]![1]).toMatchObject({ data: { code: 'MISLEADING' } });
  });

  it('"Diğer" nedeninde not zorunlu; bilinmeyen video 404', async () => {
    const { service, video, row } = await waiting();
    expect((await rejection(service.reject('TR', video.id, { code: 'OTHER' }, ME, meta))).key).toBe(
      'listing.errors.rejectNoteRequired',
    );
    await service.reject('TR', video.id, { code: 'OTHER', note: ' Bulanık ' }, ME, meta);
    expect(await row()).toMatchObject({ status: 'REJECTED', rejectNote: 'Bulanık' });
    for (const id of ['x', MISSING]) {
      expect((await rejection(service.approve('TR', id, ME, meta))).key).toBe(
        'listing.errors.videoNotFound',
      );
    }
  });

  it('karar sırasında silinen videonun açık kopyası kalmaz', async () => {
    const { service, storage, dbs, video } = await waiting();
    const copy = storage.copy.bind(storage);
    storage.copy = async (from, to) => {
      await copy(from, to);
      await dbs.TR.listingVideo.deleteMany({ where: { id: video.id } });
    };
    expect((await rejection(service.approve('TR', video.id, ME, meta))).key).toBe(
      'listing.errors.invalidTransition',
    );
    expect([...storage.objects.keys()].filter((key) => key.startsWith('public/'))).toEqual([]);
  });
});
