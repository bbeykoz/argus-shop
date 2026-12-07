import { getMarketConfig } from '@argus/config';
import sharp from 'sharp';
import { seededCatalog } from '../../test/catalog-helpers.js';
import { OTHER_ID, USER_ID, authFor, meta, rejection } from '../../test/kyc-helpers.js';
import { MemoryStorage } from '../../test/memory-storage.js';
import type { StorageService } from '../storage/storage.service.js';
import { testEnv } from '../test-env.js';
import { ListingPhotosService, minPhotos } from './listing-photos.service.js';
import type { PhotoQueue } from './photo.queue.js';
import { fakeDuplicates, fakeOcr, moderationParts } from '../../test/moderation-helpers.js';

const ME = authFor('TR');
const OTHER = { ...ME, userId: OTHER_ID };
const rules = getMarketConfig('TR').listing.photos;

async function jpeg(width = 1200, height = 900) {
  return sharp({ create: { width, height, channels: 3, background: '#8a6' } })
    .jpeg()
    .withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '41/1 0/1 0/1' } })
    .toBuffer();
}

async function setup(mode: 'manual' | 'auto' = 'manual', status = 'DRAFT') {
  const { dbs, databases, catalog, audit } = await seededCatalog();
  const storage = new MemoryStorage();
  const ocr = fakeOcr();
  const duplicates = fakeDuplicates();
  const { processor, moderation } = await moderationParts(
    databases,
    catalog,
    audit,
    testEnv({ LISTING_REVIEW_MODE: mode }),
    storage as unknown as StorageService,
    { ocr, duplicates },
  );
  const queue = { enqueue: vi.fn(async () => undefined) };
  const service = new ListingPhotosService(
    databases,
    storage as unknown as StorageService,
    catalog,
    processor,
    queue as unknown as PhotoQueue,
    moderation,
    audit,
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
  /** Tarayıcının yaptığı gibi: adres al, depoya yükle, bildir. */
  const upload = async (body?: Uint8Array, contentType = 'image/jpeg') => {
    const data = body ?? (await jpeg());
    const ticket = await service.createUpload(ME, listing.id, contentType, data.length);
    storage.upload(ticket.key, data, contentType);
    return service.register(ME, listing.id, ticket.key);
  };
  const row = async (id: string) =>
    (await dbs.TR.listingPhoto.findUnique({ where: { id } })) as Record<string, unknown>;
  return { dbs, storage, processor, queue, service, listing, upload, row, ocr, duplicates };
}

describe('ListingPhotosService', () => {
  it('yükleme → bildirim → kuyruk → işleme: orijinal silinir, WebP boyutları herkese açık', async () => {
    const { service, storage, processor, queue, listing, upload, row } = await setup();
    const ticket = await service.createUpload(ME, listing.id, 'image/png', 1000);
    expect(ticket.key).toMatch(new RegExp(`^uploads/listings/tr/${listing.id}/[0-9a-f-]{36}$`));

    const { photo, status } = await upload();
    expect(status).toBe('DRAFT');
    expect(photo).toEqual({ id: expect.any(String), status: 'PROCESSING', failReason: null });
    expect(queue.enqueue).toHaveBeenCalledWith('TR', photo.id);
    const original = (await row(photo.id)).uploadKey as string;

    await expect(processor.process('TR', photo.id)).resolves.toBe('ready');
    const ready = await row(photo.id);
    expect(ready).toMatchObject({
      status: 'READY',
      uploadKey: null,
      publicKey: `public/listings/tr/${listing.id}/${photo.id}`,
      width: 1200,
      height: 900,
      dHash: expect.stringMatching(/^[0-9a-f]{16}$/),
    });
    expect(storage.objects.has(original)).toBe(false);
    for (const size of [320, 800, 1600]) {
      const key = `public/listings/tr/${listing.id}/${photo.id}-${size}.webp`;
      expect(storage.objects.get(key)).toMatchObject({
        contentType: 'image/webp',
        cacheControl: 'public, max-age=31536000, immutable',
      });
      expect((await sharp(storage.binaries.get(key)).metadata()).exif).toBeUndefined();
    }
    // İkinci çağrı bir şey yapmaz (iş yeniden denense bile).
    await expect(processor.process('TR', photo.id)).resolves.toBe('skipped');
    await expect(processor.process('TR', '0193a5b2-7c1e-7f00-8a00-000000000000')).resolves.toBe(
      'skipped',
    );
  });

  it('görsel olmayan dosya FAILED olur ve orijinali silinir', async () => {
    const { processor, storage, upload, row } = await setup();
    const { photo } = await upload(Buffer.from('bu bir resim değil'), 'image/png');
    const key = (await row(photo.id)).uploadKey as string;
    await expect(processor.process('TR', photo.id)).resolves.toBe('rejected');
    expect(await row(photo.id)).toMatchObject({
      status: 'FAILED',
      failReason: 'unreadable',
      uploadKey: null,
    });
    expect(storage.objects.has(key)).toBe(false);
  });

  it('depo hatası yeniden denenir; denemeler bitince FAILED', async () => {
    const { processor, storage, upload, row } = await setup();
    const { photo } = await upload();
    const get = storage.get.bind(storage);
    storage.get = () => Promise.reject(new Error('s3 down'));
    await expect(processor.process('TR', photo.id)).rejects.toThrow('s3 down');
    expect((await row(photo.id)).status).toBe('PROCESSING');
    await processor.markFailed('TR', photo.id);
    expect(await row(photo.id)).toMatchObject({ status: 'FAILED', failReason: 'processing_error' });
    storage.get = get;
    await processor.markFailed('TR', photo.id);
    await processor.markFailed('TR', '0193a5b2-7c1e-7f00-8a00-000000000000');
  });

  it('işlenirken silinen fotoğrafın yazılan dosyaları da silinir', async () => {
    const { processor, storage, upload, dbs } = await setup();
    const { photo } = await upload();
    const put = storage.put.bind(storage);
    storage.put = async (...args: Parameters<typeof put>) => {
      await dbs.TR.listingPhoto.deleteMany({ where: { id: photo.id } });
      return put(...args);
    };
    await expect(processor.process('TR', photo.id)).resolves.toBe('skipped');
    expect([...storage.objects.keys()]).toEqual([]);
  });

  it('dosya türü, boyut, adet ve anahtar denetimi', async () => {
    const { service, storage, listing, upload, dbs } = await setup();
    const type = await rejection(service.createUpload(ME, listing.id, 'image/gif', 100));
    expect(type.key).toBe('listing.errors.photoTypeInvalid');
    const size = await rejection(
      service.createUpload(ME, listing.id, 'image/jpeg', rules.maxBytes + 1),
    );
    expect(size).toMatchObject({ key: 'listing.errors.photoTooLarge' });
    expect(size.details.values).toEqual({ max: 15 });

    for (const key of [
      'uploads/listings/tr/other/0193a5b2-7c1e-7f00-8a00-000000000000',
      `uploads/listings/tr/${listing.id}/../x`,
      `uploads/listings/tr/${listing.id}/0193a5b2-7c1e-7f00-8a00-000000000000`,
    ]) {
      expect((await rejection(service.register(ME, listing.id, key))).key).toBe(
        'listing.errors.photoMissing',
      );
    }
    // Tarayıcı beyanından farklı tür yüklenmişse.
    const ticket = await service.createUpload(ME, listing.id, 'image/jpeg', 10);
    storage.upload(ticket.key, new Uint8Array(10), 'text/html');
    expect((await rejection(service.register(ME, listing.id, ticket.key))).key).toBe(
      'listing.errors.photoTypeInvalid',
    );
    // Aynı yükleme iki kez bağlanamaz.
    const { photo } = await upload();
    const used = (await dbs.TR.listingPhoto.findUnique({ where: { id: photo.id } })) as {
      uploadKey: string;
    };
    expect((await rejection(service.register(ME, listing.id, used.uploadKey))).key).toBe(
      'listing.errors.photoMissing',
    );

    await dbs.TR.listingPhoto.createMany({
      data: Array.from({ length: rules.max - 1 }, (_, i) => ({
        listingId: listing.id,
        sortOrder: i + 1,
        status: 'READY',
      })),
    });
    const full = await rejection(service.createUpload(ME, listing.id, 'image/jpeg', 100));
    expect(full).toMatchObject({ key: 'listing.errors.tooManyPhotos' });
    expect(full.details.values).toEqual({ max: rules.max });
  });

  it('başkasının ilanı bulunamaz; satılmış ilana fotoğraf eklenmez', async () => {
    const { service, listing, dbs } = await setup();
    expect((await rejection(service.createUpload(OTHER, listing.id, 'image/jpeg', 1))).key).toBe(
      'listing.errors.notFound',
    );
    expect((await rejection(service.createUpload(ME, 'x', 'image/jpeg', 1))).key).toBe(
      'listing.errors.notFound',
    );
    await dbs.TR.listing.update({ where: { id: listing.id }, data: { status: 'SOLD' } });
    expect((await rejection(service.createUpload(ME, listing.id, 'image/jpeg', 1))).key).toBe(
      'listing.errors.invalidTransition',
    );
  });

  it('elle incelemede yayındaki ilana fotoğraf eklemek yeniden incelemeye düşürür', async () => {
    const manual = await setup('manual', 'ACTIVE');
    await expect(manual.upload()).resolves.toMatchObject({ status: 'PENDING_REVIEW' });
    expect(
      await manual.dbs.TR.listingEvent.findFirst({ where: { listingId: manual.listing.id } }),
    ).toMatchObject({ fromStatus: 'ACTIVE', toStatus: 'PENDING_REVIEW', actorId: USER_ID });
    const auto = await setup('auto', 'ACTIVE');
    await expect(auto.upload()).resolves.toMatchObject({ status: 'ACTIVE' });
  });

  it('eşzamanlı durum değişikliğinde kayıt çakışma verir', async () => {
    const { service, storage, listing, dbs } = await setup();
    const ticket = await service.createUpload(ME, listing.id, 'image/jpeg', 10);
    storage.upload(ticket.key, new Uint8Array(10), 'image/jpeg');
    const head = storage.head.bind(storage);
    storage.head = async (key: string) => {
      await dbs.TR.listing.update({
        where: { id: listing.id },
        data: { status: 'PENDING_REVIEW' },
      });
      return head(key);
    };
    expect((await rejection(service.register(ME, listing.id, ticket.key))).key).toBe(
      'listing.errors.invalidTransition',
    );
  });

  it('silme: dosyalar gider; yayındaki ilan asgari fotoğrafın altına inemez', async () => {
    const { service, storage, processor, listing, upload, dbs } = await setup();
    const a = (await upload()).photo;
    const b = (await upload()).photo;
    await processor.process('TR', a.id);
    await processor.process('TR', b.id);
    expect(minPhotos('TR', 'VEHICLE')).toBe(1);

    await dbs.TR.listing.update({ where: { id: listing.id }, data: { status: 'ACTIVE' } });
    await service.remove(ME, listing.id, a.id);
    expect([...storage.objects.keys()].some((k) => k.includes(a.id))).toBe(false);
    const last = await rejection(service.remove(ME, listing.id, b.id));
    expect(last).toMatchObject({ key: 'listing.errors.photosRequired' });
    expect(last.details.values).toEqual({ min: 1 });

    // Taslakta son fotoğraf da silinir; işlenmekte olanın orijinali de.
    await dbs.TR.listing.update({ where: { id: listing.id }, data: { status: 'DRAFT' } });
    await service.remove(ME, listing.id, b.id);
    const c = (await upload()).photo;
    await service.remove(ME, listing.id, c.id);
    expect([...storage.objects.keys()]).toEqual([]);
    expect((await rejection(service.remove(ME, listing.id, c.id))).key).toBe(
      'listing.errors.photoNotFound',
    );
    expect((await rejection(service.remove(ME, listing.id, 'x'))).key).toBe(
      'listing.errors.photoNotFound',
    );
  });

  it('sıralama bütün fotoğrafları bir kez içermeli', async () => {
    const { service, listing, upload, dbs } = await setup();
    const a = (await upload()).photo;
    const b = (await upload()).photo;
    await service.reorder(ME, listing.id, [b.id, a.id]);
    const rows = (await dbs.TR.listingPhoto.findMany({ orderBy: { sortOrder: 'asc' } })) as {
      id: string;
    }[];
    expect(rows.map((r) => r.id)).toEqual([b.id, a.id]);
    for (const ids of [[a.id], [a.id, a.id], [a.id, '0193a5b2-7c1e-7f00-8a00-000000000000']]) {
      expect((await rejection(service.reorder(ME, listing.id, ids))).key).toBe(
        'listing.errors.photoOrderInvalid',
      );
    }
  });

  it('takılan fotoğraflar yeniden kuyruğa alınır', async () => {
    const { service, queue, upload, dbs } = await setup();
    const { photo } = await upload();
    queue.enqueue.mockClear();
    expect(await service.requeueStuck('TR')).toBe(0);
    await dbs.TR.listingPhoto.updateMany({
      where: { id: photo.id },
      data: { updatedAt: new Date(Date.now() - 11 * 60_000) },
    });
    expect(await service.requeueStuck('TR')).toBe(1);
    expect(queue.enqueue).toHaveBeenCalledWith('TR', photo.id);
  });
});

describe('fotoğraf moderasyonu (ADR-0014)', () => {
  const RELATED = '0193a5b2-7c1e-7f00-8a00-0000000000aa';
  const STAFF = { ...authFor('BG'), userId: OTHER_ID };
  const flags = (ctx: Awaited<ReturnType<typeof setup>>) =>
    ctx.dbs.TR.listingFlag.findMany({ where: { listingId: ctx.listing.id } });
  const listingRow = (ctx: Awaited<ReturnType<typeof setup>>) =>
    ctx.dbs.TR.listing.findUnique({ where: { id: ctx.listing.id } });

  it('fotoğrafta telefon, IBAN veya e-posta: fotoğraf reddedilir, hiçbir dosya yayımlanmaz', async () => {
    const ctx = await setup('auto');
    ctx.ocr.text = 'Satılık\nTel: 0532 123 45 67';
    const { photo } = await ctx.upload();
    await expect(ctx.processor.process('TR', photo.id)).resolves.toBe('rejected');
    expect(await ctx.row(photo.id)).toMatchObject({
      status: 'FAILED',
      failReason: 'contact_info',
      uploadKey: null,
    });
    expect([...ctx.storage.objects.keys()]).toEqual([]);
    expect(await flags(ctx)).toEqual([]);
    expect(ctx.duplicates.find).not.toHaveBeenCalled();
  });

  it('şüpheli yazı: yayındaki ilan otomatik modda incelemeye düşer', async () => {
    const ctx = await setup('auto', 'ACTIVE');
    ctx.ocr.text = 'Temiz replika saat';
    const { photo, status } = await ctx.upload();
    expect(status).toBe('ACTIVE');
    await expect(ctx.processor.process('TR', photo.id)).resolves.toBe('ready');
    expect(await flags(ctx)).toEqual([
      expect.objectContaining({
        source: 'PHOTO_TEXT',
        code: 'COUNTERFEIT',
        photoId: photo.id,
        excerpt: 'temiz replika saat',
      }),
    ]);
    expect(await listingRow(ctx)).toMatchObject({ status: 'PENDING_REVIEW', openFlags: 1 });
    expect(
      await ctx.dbs.TR.listingEvent.findFirst({ where: { listingId: ctx.listing.id } }),
    ).toMatchObject({
      fromStatus: 'ACTIVE',
      toStatus: 'PENDING_REVIEW',
      actorId: null,
      reason: 'auto_moderation',
    });
  });

  it('bağlantı ve kopya fotoğraf yalnızca işaretlenir; taslak taslak kalır', async () => {
    const ctx = await setup('auto');
    ctx.ocr.text = 'www.marka.com';
    ctx.duplicates.find.mockResolvedValueOnce([RELATED]);
    const { photo } = await ctx.upload();
    await expect(ctx.processor.process('TR', photo.id)).resolves.toBe('ready');
    const ready = await ctx.row(photo.id);
    expect(ctx.duplicates.find).toHaveBeenCalledWith(
      'TR',
      { id: photo.id, dHash: ready.dHash },
      USER_ID,
    );
    const found = await flags(ctx);
    expect(found.map((f) => [f.source, f.code, f.relatedListingId]).sort()).toEqual([
      ['DUPLICATE_PHOTO', 'DUPLICATE', RELATED],
      ['PHOTO_TEXT', 'CONTACT_LINK', null],
    ]);
    expect(await listingRow(ctx)).toMatchObject({ status: 'DRAFT', openFlags: 2 });

    // Fotoğraf silinince açık işaretleri de kalkar.
    await ctx.service.remove(ME, ctx.listing.id, photo.id);
    expect(await flags(ctx)).toEqual([]);
    expect(await listingRow(ctx)).toMatchObject({ openFlags: 0 });
  });

  it('elle modda işaret durumu değiştirmez (kayıt zaten incelemeye düşürdü)', async () => {
    const ctx = await setup('manual', 'ACTIVE');
    ctx.ocr.text = 'replika';
    const { photo, status } = await ctx.upload();
    expect(status).toBe('PENDING_REVIEW');
    await ctx.processor.process('TR', photo.id);
    expect(await listingRow(ctx)).toMatchObject({ status: 'PENDING_REVIEW', openFlags: 1 });
    expect(await ctx.dbs.TR.listingEvent.count({ where: { listingId: ctx.listing.id } })).toBe(1);
  });

  it('işlenirken silinen fotoğrafın işaretleri yazılmaz', async () => {
    const ctx = await setup('auto');
    ctx.ocr.text = 'replika';
    const { photo } = await ctx.upload();
    ctx.ocr.read.mockImplementationOnce(async () => {
      await ctx.dbs.TR.listingPhoto.deleteMany({ where: { id: photo.id } });
      return 'replika';
    });
    await expect(ctx.processor.process('TR', photo.id)).resolves.toBe('skipped');
    expect(await flags(ctx)).toEqual([]);
  });

  it('moderatör incelemedeki ilandan fotoğraf kaldırır: dosyalar, işaretler, denetim kaydı', async () => {
    const ctx = await setup('auto', 'PENDING_REVIEW');
    ctx.ocr.text = 'replika';
    const { photo } = await ctx.upload();
    await ctx.processor.process('TR', photo.id);
    expect(await listingRow(ctx)).toMatchObject({ openFlags: 1 });

    const bad = '0193a5b2-7c1e-7f00-8a00-000000000000';
    expect(
      (await rejection(ctx.service.removeByModerator('TR', bad, photo.id, STAFF, meta))).key,
    ).toBe('listing.errors.notFound');
    expect(
      (await rejection(ctx.service.removeByModerator('TR', ctx.listing.id, bad, STAFF, meta))).key,
    ).toBe('listing.errors.photoNotFound');
    await ctx.service.removeByModerator('TR', ctx.listing.id, photo.id, STAFF, meta);
    expect(await ctx.row(photo.id)).toBeNull();
    expect([...ctx.storage.objects.keys()]).toEqual([]);
    expect(await listingRow(ctx)).toMatchObject({ openFlags: 0 });
    expect(
      await ctx.dbs.TR.auditLog.findFirst({ where: { action: 'listing.photo_removed' } }),
    ).toMatchObject({
      actorId: OTHER_ID,
      targetId: ctx.listing.id,
      metadata: { photoId: photo.id, actorMarket: 'BG' },
    });
  });

  it('moderatör yalnızca incelemedeki ilandan fotoğraf kaldırır', async () => {
    const ctx = await setup('auto', 'ACTIVE');
    const { photo } = await ctx.upload();
    expect(
      (await rejection(ctx.service.removeByModerator('TR', ctx.listing.id, photo.id, STAFF, meta)))
        .key,
    ).toBe('listing.errors.invalidTransition');
  });
});
