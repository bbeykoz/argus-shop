import request from 'supertest';
import { PasswordService } from '../src/auth/password.service.js';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { PiiCrypto } from '../src/crypto/pii-crypto.service.js';
import { seedDemo } from '../src/demo/demo-seed.js';
import { DigitalCrypto } from '../src/digital/digital-crypto.service.js';
import { PlacesService } from '../src/places/places.service.js';
import { StorageService } from '../src/storage/storage.service.js';
import { createHarness, type Harness } from './int/harness.js';

/** ADR-0109: deneme sunucusunun kısa parolalı hesabı ve örnek ilanları. */
const TR = 'tr.localhost';
let h: Harness;
const http = () => request(h.app.getHttpServer());

const run = () =>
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
    },
  );

beforeAll(async () => {
  h = await createHarness({ TRIAL_LOGIN_DOMAIN: 'argus.test', ALLOW_DEV_PROVIDERS: 'true' });
  await h.app.get(CatalogSeeder).seed('TR');
  await h.app.get(PlacesService).import('TR');
  await h.reset();
}, 120_000);
afterAll(async () => {
  // Adres birimleri ve ilanlar sonraki test dosyalarına kalmasın.
  await h.databases.db('TR').$executeRawUnsafe('TRUNCATE "Place", "Listing" CASCADE');
  await h.close();
});

describe('örnek veri', () => {
  it('hesap 2FA olmadan panele girer; ilanlar görünür; ikinci çalıştırma bir şey eklemez', async () => {
    const first = await run();
    expect(first.listings).toBeGreaterThan(150);
    expect(first.photos).toBeGreaterThanOrEqual(first.listings);
    expect(h.storage.objects.size).toBe(first.photos * 3);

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

    const row = await h.databases.db('TR').listing.findFirstOrThrow({
      where: { status: 'ACTIVE', category: { key: 'vehicles.cars' } },
    });
    const detail = await http().get(`/v1/listings/tr_${row.id}`).set('Host', TR).expect(200);
    expect(detail.body.title).toBe(row.title);
    expect(detail.body.photos.length).toBeGreaterThan(0);

    await expect(run()).resolves.toMatchObject({ listings: 0, photos: 0 });
  }, 180_000);
});
