import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { PasswordService } from '../src/auth/password.service.js';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { PiiCrypto } from '../src/crypto/pii-crypto.service.js';
import { DEMO_REQUESTS } from '../src/demo/demo-requests.js';
import type { PhotoLibrary } from '../src/demo/demo-photos.js';
import { seedDemo } from '../src/demo/demo-seed.js';
import { DigitalCrypto } from '../src/digital/digital-crypto.service.js';
import { ledger } from '../src/ledger/ledger.js';
import { PlacesService } from '../src/places/places.service.js';
import { StorageService } from '../src/storage/storage.service.js';
import { createHarness, type Harness } from './int/harness.js';

/** ADR-0109: deneme sunucusunun kısa parolalı hesabı ve örnek ilanları. */
const TR = 'tr.localhost';
let h: Harness;
const http = () => request(h.app.getHttpServer());

const run = (library?: PhotoLibrary) =>
  seedDemo(
    {
      databases: h.databases,
      places: h.app.get(PlacesService),
      pii: h.app.get(PiiCrypto),
      digital: h.app.get(DigitalCrypto),
      passwords: h.app.get(PasswordService),
      storage: h.app.get(StorageService),
    },
    {
      market: 'TR',
      domain: 'argus.test',
      login: 'deneme',
      password: 'deneme',
      now: new Date(),
      maxPerCategory: 1,
      ...(library && { library }),
    },
  );

beforeAll(async () => {
  h = await createHarness({ TRIAL_LOGIN_DOMAIN: 'argus.test', ALLOW_DEV_PROVIDERS: 'true' });
  await h.app.get(CatalogSeeder).seed('TR');
  await h.app.get(PlacesService).import('TR');
  await h.reset();
}, 120_000);
afterAll(async () => {
  // Adres birimleri, ilanlar ve siparişler sonraki test dosyalarına kalmasın.
  await h.reset();
  await h.databases.db('TR').$executeRawUnsafe('TRUNCATE "Place", "Listing" CASCADE');
  await h.close();
});

describe('örnek veri', () => {
  it('hesap 2FA olmadan panele girer; ilanlar görünür; ikinci çalıştırma bir şey eklemez', async () => {
    const first = await run();
    expect(first.listings).toBeGreaterThan(150);
    expect(first.photos).toBeGreaterThanOrEqual(first.listings);
    expect(first.storeBrands).toBeGreaterThan(5);
    expect(first.coupons).toBeGreaterThan(5);
    expect(first.multiBuys).toBe(4);
    expect(first.refreshed).toBe(0);
    expect(first.requests).toBe(DEMO_REQUESTS.length);
    expect(first.drops).toBeGreaterThan(5);
    expect(first.views).toBeGreaterThan(first.listings / 2);
    // Fotoğraf başına üç boy, mağaza başına logo ve kapak.
    const files = first.photos * 3 + first.storeBrands * 2;
    expect(h.storage.objects.size).toBe(files);

    const login = await http()
      .post('/v1/auth/login')
      .set('Host', TR)
      .send({ email: 'deneme@argus.test', password: 'deneme' })
      .expect(200);
    const auth = { Authorization: `Bearer ${login.body.accessToken as string}` };
    const me = await http().get('/v1/me').set('Host', TR).set(auth).expect(200);
    expect(me.body).toMatchObject({ staffMarkets: ['TR', 'BG'], kycLevel: 2 });
    // Personel ucu ikinci adım istemeden yanıt verir.
    await http().get('/v1/admin/tr/catalog/categories').set('Host', TR).set(auth).expect(200);

    const wanted = await http().get('/v1/buy-requests').set('Host', TR).expect(200);
    expect(wanted.body).toMatchObject({ enabled: true, total: DEMO_REQUESTS.length });

    const row = await h.databases.db('TR').listing.findFirstOrThrow({
      where: { status: 'ACTIVE', category: { key: 'vehicles.cars' } },
    });
    const detail = await http().get(`/v1/listings/${row.id}`).set('Host', TR).expect(200);
    expect(detail.body.title).toBe(row.title);
    expect(detail.body.photos.length).toBeGreaterThan(0);

    // Canlı görünen site: siparişler, yorumlar, sorular; defter dengeli (giydirme son2).
    const db = h.databases.db('TR');
    expect(first.orders).toBeGreaterThan(10);
    expect(await db.order.count({ where: { status: 'COMPLETED' } })).toBe(first.orders);
    expect(await db.journalEntry.count()).toBe(first.orders * 2);
    expect(await ledger.trialBalance(db)).toBe(0n);
    expect(await ledger.balance(db, { type: 'ESCROW' })).toBe(0n);
    for (const count of [first.reviews, first.questions, first.favorites, first.follows]) {
      expect(count).toBeGreaterThan(5);
    }
    // Deneme hesabının gelen kutusu dolu gelir; karşı tarafın son iletisi okunmamıştır.
    expect(first.conversations).toBeGreaterThan(4);
    const inbox = await http().get('/v1/conversations').set('Host', TR).set(auth).expect(200);
    expect(inbox.body.items).toHaveLength(first.conversations);
    const unread = await http()
      .get('/v1/conversations/unread')
      .set('Host', TR)
      .set(auth)
      .expect(200);
    expect(unread.body.conversations).toBeGreaterThan(1);
    const recent = await http().get('/v1/digital/recent-deliveries').set('Host', TR).expect(200);
    expect(recent.body.items.length).toBeGreaterThanOrEqual(3);
    // Kodlu siparişte alıcı kodunu görebilir: her adet için satılmış bir kod.
    const instant = await db.order.findMany({ where: { digitalDelivery: 'INSTANT' } });
    expect(instant.length).toBeGreaterThan(0);
    expect(await db.digitalCode.count({ where: { status: 'SOLD' } })).toBe(
      instant.reduce((sum, order) => sum + order.quantity, 0),
    );
    const review = await db.review.findFirstOrThrow({ where: { comment: { not: null } } });
    expect(review.locale).toBe('tr');

    await expect(run()).resolves.toMatchObject({
      listings: 0,
      photos: 0,
      orders: 0,
      reviews: 0,
      questions: 0,
      favorites: 0,
      follows: 0,
      videos: 0,
      conversations: 0,
      storeBrands: 0,
      coupons: 0,
      multiBuys: 0,
      refreshed: 0,
      views: 0,
      requests: 0,
      // İndirimlerin günü yenilenir, sayısı değişmez.
      drops: first.drops,
    });
    const changed = await db.listingPriceChange.groupBy({
      by: ['listingId'],
      _count: { _all: true },
    });
    expect(changed).toHaveLength(first.drops);
    expect(changed.every((change) => change._count._all === 1)).toBe(true);
    expect(await db.journalEntry.count()).toBe(first.orders * 2);

    // Önceki sürümden kalan ilan yenilenir; başlığını sahibinin değiştirdiği ilan kalır.
    const old = await db.listing.findFirstOrThrow({
      where: { status: 'ACTIVE', category: { key: 'vehicles.suv' } },
    });
    const change = (id: string, title: string, description: string) =>
      db.listing.update({ where: { id }, data: { title, description } });
    await change(old.id, 'Eski başlık', 'Eski başlık\nEski açıklama');
    await change(row.id, 'Benim aracım', row.description);
    await expect(run()).resolves.toMatchObject({ refreshed: 1 });
    const titles = await db.listing.findMany({
      where: { id: { in: [old.id, row.id] } },
      select: { title: true },
    });
    expect(titles.map(({ title }) => title).sort()).toEqual(['Benim aracım', old.title].sort());
    await change(row.id, row.title, row.description);

    // Bedenler gelmeden önce eklenmiş mağaza ürününe bedenleri eklenir (ADR-0138).
    const sized = await db.listing.findFirstOrThrow({
      where: { status: 'ACTIVE', hasVariants: true },
      include: { variants: true },
    });
    await db.listingVariant.deleteMany({ where: { listingId: sized.id } });
    await db.listing.update({ where: { id: sized.id }, data: { hasVariants: false, stock: 1 } });
    await run();
    await expect(
      db.listing.findUniqueOrThrow({ where: { id: sized.id }, include: { variants: true } }),
    ).resolves.toMatchObject({
      hasVariants: true,
      stock: sized.variants.reduce((sum, variant) => sum + variant.stock, 0),
      variants: { length: sized.variants.length },
    });

    // Gerçek fotoğraflar çizimlerin yerine geçer; eski dosyalar silinir, tekrarı bir şey yapmaz.
    const dir = await mkdtemp(join(tmpdir(), 'argus-photos-'));
    try {
      const file = join(dir, 'car.jpg');
      await sharp({ create: { width: 1200, height: 900, channels: 3, background: '#2266aa' } })
        .jpeg()
        .toFile(file);
      const library = new Map([['cars', [file]]]);
      const replaced = await run(library);
      expect(replaced.realPhotos).toBeGreaterThan(0);
      const after = await http().get(`/v1/listings/${row.id}`).set('Host', TR).expect(200);
      const ids = (body: { photos: { id: string }[] }) => body.photos.map((photo) => photo.id);
      expect(after.body.photos).toHaveLength(detail.body.photos.length);
      expect(ids(after.body)).not.toEqual(ids(detail.body));
      expect(h.storage.objects.size).toBe(files);
      await expect(run(library)).resolves.toMatchObject({ realPhotos: 0, photos: 0 });
      // Sahibinin kendi fotoğrafını koyduğu ilana örnek fotoğraf geri gelmez.
      await db.listingPhoto.deleteMany({ where: { listingId: row.id } });
      await db.listingPhoto.create({
        data: { listingId: row.id, status: 'READY', sortOrder: 0, dHash: 'a'.repeat(16) },
      });
      await expect(run(library)).resolves.toMatchObject({ realPhotos: 0 });
      expect(await db.listingPhoto.count({ where: { listingId: row.id } })).toBe(1);
    } finally {
      await rm(dir, { recursive: true });
    }
  }, 180_000);
});
