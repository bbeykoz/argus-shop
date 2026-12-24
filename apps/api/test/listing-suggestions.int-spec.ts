import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { signedUp } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/** Faz 9d-1 uçtan uca: fotoğraftan öneri (yükleme adresi → öneri → dosya silinir). */
const TR = 'tr.localhost';
const CARS = stableId('category:vehicles.cars');
const SHOES = stableId('category:fashion.shoes.women.sneakers');
const VEHICLES = stableId('category:vehicles');

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  h = await createHarness({ LISTING_SUGGESTIONS_PER_DAY: '2' });
  await h.app.get(CatalogSeeder).seed('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function activeListings(categoryId: string, count: number) {
  const db = h.databases.db('TR');
  const seller = await db.user.create({
    data: {
      market: 'TR',
      locale: 'tr',
      emailHash: `hash-${randomUUID()}`,
      emailEnc: 'enc',
      passwordHash: 'hash',
      status: 'ACTIVE',
    },
  });
  for (let i = 0; i < count; i++) {
    await db.listing.create({
      data: {
        sellerId: seller.id,
        categoryId,
        title: `İlan ${i} başlığı uzun`,
        description: 'Açıklama metni en az birkaç kelime içerir.',
        originalLocale: 'tr',
        currency: 'TRY',
        status: 'ACTIVE',
        publishedAt: new Date(),
        attributes: {},
      },
    });
  }
}

async function upload(auth: Record<string, string>) {
  const ticket = await http()
    .post('/v1/listing-suggestions/upload-url')
    .set('Host', TR)
    .set(auth)
    .send({ contentType: 'image/jpeg', size: 3 })
    .expect(200);
  h.storage.upload(ticket.body.key, new Uint8Array([1, 2, 3]), 'image/jpeg');
  return ticket.body.key as string;
}

describe('fotoğraftan ilan önerisi', () => {
  it('popüler yaprak kategorileri yoluyla önerir, dosyayı siler, günlük sınırı uygular', async () => {
    await activeListings(SHOES, 3);
    await activeListings(CARS, 2);
    const me = bearer((await signedUp(h, TR, 'oneri@example.com')).accessToken);

    const key = await upload(me);
    expect(key).toMatch(/^uploads\/suggestions\/tr\//);
    const res = await http()
      .post('/v1/listing-suggestions')
      .set('Host', TR)
      .set(me)
      .send({ key })
      .expect(200);
    expect(res.body.title).toBeNull();
    expect(res.body.categories).toEqual([
      expect.objectContaining({ id: SHOES, listingType: 'PHYSICAL' }),
      expect.objectContaining({ id: CARS, name: 'Otomobil', listingType: 'VEHICLE' }),
    ]);
    expect(res.body.categories[1].parents).toEqual(['Vasıta']);
    expect(res.body.categories.map((c: { id: string }) => c.id)).not.toContain(VEHICLES);
    expect(h.storage.objects.has(key)).toBe(false);

    // Silinen dosyayla ikinci kez sorulamaz.
    const again = await http()
      .post('/v1/listing-suggestions')
      .set('Host', TR)
      .set(me)
      .send({ key })
      .expect(422);
    expect(again.body.code).toBe('listing.errors.photoMissing');

    await http()
      .post('/v1/listing-suggestions')
      .set('Host', TR)
      .set(me)
      .send({ key: await upload(me) })
      .expect(200);
    const limited = await http()
      .post('/v1/listing-suggestions')
      .set('Host', TR)
      .set(me)
      .send({ key: await upload(me) })
      .expect(429);
    expect(limited.body.message).toMatch(/sınırına ulaştın/);
  });

  it('oturum ister; başkasının dosyasını ve büyük dosyayı reddeder', async () => {
    await http()
      .post('/v1/listing-suggestions/upload-url')
      .set('Host', TR)
      .send({ contentType: 'image/jpeg', size: 3 })
      .expect(401);
    const owner = bearer((await signedUp(h, TR, 'sahip@example.com')).accessToken);
    const other = bearer((await signedUp(h, TR, 'diger@example.com')).accessToken);
    const key = await upload(owner);
    await http()
      .post('/v1/listing-suggestions')
      .set('Host', TR)
      .set(other)
      .send({ key })
      .expect(422);
    expect(h.storage.objects.has(key)).toBe(true);

    const big = await http()
      .post('/v1/listing-suggestions/upload-url')
      .set('Host', TR)
      .set(owner)
      .send({ contentType: 'image/jpeg', size: 2 * 1024 * 1024 })
      .expect(400);
    expect(big.body.code).toBe('listing.errors.photoTooLarge');
    await http()
      .post('/v1/listing-suggestions/upload-url')
      .set('Host', TR)
      .set(owner)
      .send({ contentType: 'image/heic', size: 3 })
      .expect(400);
  });
});
