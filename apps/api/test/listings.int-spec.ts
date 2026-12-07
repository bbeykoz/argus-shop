import { generate } from 'otplib';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { ListingsService } from '../src/listings/listings.service.js';
import { PhotoProcessor } from '../src/listings/photo-processor.service.js';
import sharp from 'sharp';
import { PlacesService, placeId } from '../src/places/places.service.js';
import { PASSWORD, signedUp, withPhone } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 2b uçtan uca: adres birimleri, ilan yaşam döngüsü (taslak → KYC 1 ile yayın → elle
 * inceleme → düzenleme → süre ve yenileme), market ayrımı ve doğrulama hataları.
 */
const TR = 'tr.localhost';
const BG = 'bg.localhost';
const CARS = stableId('category:vehicles.cars');
const VEHICLES = stableId('category:vehicles');
const EPIN = stableId('category:digital.epin');
const SHOES = stableId('category:fashion.shoes');
const KADIKOY = placeId('TR', '34-kadikoy');
const ISTANBUL = placeId('TR', '34');
const SOFIA = placeId('BG', '68134');

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');

beforeAll(async () => {
  h = await createHarness({ LISTING_REVIEW_MODE: 'manual' });
  const seeder = h.app.get(CatalogSeeder);
  const places = h.app.get(PlacesService);
  for (const market of ['TR', 'BG'] as const) {
    await seeder.seed(market);
    await places.import(market);
  }
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

const car = {
  categoryId: CARS,
  title: 'Sahibinden temiz Renault Clio',
  description: 'Bakımları yetkili serviste yapıldı, boyasız, değişensiz. Takas düşünülmez.',
  attributes: {
    brand: 'renault',
    model: 'renault-clio',
    year: 2019,
    km: 64_000,
    fuel: 'diesel',
    gear: 'manual',
    body: 'hatchback',
  },
  priceMinor: 85_000_000,
  delivery: [],
  safePayment: true,
  placeId: KADIKOY,
  neighborhood: 'Moda',
};

/** Konum bilgisi gömülü örnek fotoğraf. */
const photoBytes = (color = '#8a6') =>
  sharp({ create: { width: 1200, height: 900, channels: 3, background: color } })
    .jpeg()
    .withExif({
      IFD0: { Artist: 'Gizli Kisi' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '41/1 0/1 0/1' },
    })
    .toBuffer();

/**
 * Tarayıcının yaptığını taklit eder: yükleme adresi al, depoya yükle, bildir; sonra kuyruk
 * işçisinin yerine işler (testte işçi kapalı).
 */
async function addPhoto(host: string, auth: Record<string, string>, listingId: string) {
  const body = await photoBytes();
  const ticket = await http()
    .post(`/v1/me/listings/${listingId}/photos/upload-url`)
    .set('Host', host)
    .set(auth)
    .send({ contentType: 'image/jpeg', size: body.length })
    .expect(200);
  h.storage.upload(ticket.body.key, body, 'image/jpeg');
  const registered = await http()
    .post(`/v1/me/listings/${listingId}/photos`)
    .set('Host', host)
    .set(auth)
    .send({ key: ticket.body.key })
    .expect(202);
  const market = host === BG ? 'BG' : 'TR';
  await h.app.get(PhotoProcessor).process(market, registered.body.photo.id);
  return registered.body as { photo: { id: string }; status: string };
}

/** Kayıt, TOTP, rol ve ikinci adımlı oturum (moderatör). */
async function moderator(email: string, markets: ('TR' | 'BG')[]) {
  const plain = await signedUp(h, TR, email);
  const setup = await http()
    .post('/v1/me/2fa/totp/setup')
    .set(bearer(plain.accessToken))
    .expect(200);
  const enabled = await http()
    .post('/v1/me/2fa/totp/enable')
    .set(bearer(plain.accessToken))
    .send({ code: await generate({ secret: setup.body.secret }) })
    .expect(200);
  await h.databases.db('TR').user.update({
    where: { id: uuid(plain.user.id) },
    data: { staffRoles: ['MODERATOR'], staffMarkets: markets },
  });
  const first = await http()
    .post('/v1/auth/login')
    .set('Host', TR)
    .send({ email, password: PASSWORD })
    .expect(200);
  const second = await http()
    .post('/v1/auth/login/mfa')
    .send({ mfaToken: first.body.mfaToken, code: enabled.body.recoveryCodes[0] })
    .expect(200);
  return second.body.accessToken as string;
}

describe('adres birimleri', () => {
  it('TR: 81 il, ilçeler; Türkçe sıralama', async () => {
    const provinces = await http().get('/v1/places').set('Host', TR).expect(200);
    expect(provinces.body).toHaveLength(81);
    expect(provinces.body[0]).toMatchObject({ code: '01', name: 'Adana', level: 1 });
    expect(provinces.body.map((p: { name: string }) => p.name).slice(5, 9)).toEqual([
      'Amasya',
      'Ankara',
      'Antalya',
      'Ardahan',
    ]);
    const districts = await http()
      .get('/v1/places')
      .query({ parent: ISTANBUL })
      .set('Host', TR)
      .expect(200);
    expect(districts.body).toHaveLength(39);
    expect(districts.body).toContainEqual({
      id: KADIKOY,
      code: '34-kadikoy',
      level: 2,
      name: 'Kadıköy',
    });
  });

  it('BG: Bulgarcada Kiril, Türkçe ve İngilizcede Latin ad', async () => {
    const bg = await http().get('/v1/places').set('Host', BG).expect(200);
    expect(bg.body).toHaveLength(28);
    expect(bg.body.map((p: { name: string }) => p.name)).toContain('София (столица)');
    const tr = await http().get('/v1/places').set('Host', BG).set('X-Argus-Locale', 'tr');
    expect(tr.body.map((p: { name: string }) => p.name)).toContain('Sofia (stolitsa)');
    const villages = await http()
      .get('/v1/places')
      .query({ parent: placeId('BG', 'SOF46') })
      .set('Host', BG)
      .expect(200);
    expect(villages.body).toContainEqual(expect.objectContaining({ id: SOFIA, name: 'София' }));
  });

  it('geçersiz veya başka markete ait üst birim 404', async () => {
    const bad = await http().get('/v1/places').query({ parent: 'x' }).set('Host', TR).expect(404);
    expect(bad.body.code).toBe('listing.errors.placeNotFound');
    await http().get('/v1/places').query({ parent: SOFIA }).set('Host', TR).expect(404);
  });
});

describe('ilan yaşam döngüsü (elle inceleme)', () => {
  it('taslak → KYC 1 ile yayın → onay → fiyat düşüşü → düzenleme → red → yeniden onay', async () => {
    const seller = await signedUp(h, TR, 'seller@example.com');
    const auth = bearer(seller.accessToken);
    const draft = await http()
      .post('/v1/me/listings')
      .set('Host', TR)
      .set(auth)
      .send({ categoryId: CARS, title: 'Renault Clio', attributes: { brand: 'renault' } })
      .expect(201);
    const id = draft.body.id as string;

    // Taslak için giriş yeter; yayın doğrulanmış telefon ister.
    const kyc = await http()
      .post(`/v1/me/listings/${id}/publish`)
      .set('Host', TR)
      .set(auth)
      .expect(403);
    expect(kyc.body.code).toBe('kyc.errors.levelRequired');
    const verified = await withPhone(h, TR, 'seller2@example.com', '+905321234567');
    const me = bearer(verified.accessToken);
    const own = await http().post('/v1/me/listings').set('Host', TR).set(me).send(car).expect(201);
    const listing = own.body.id as string;
    await addPhoto(TR, me, listing);

    // Başkasının ilanı: bulunamadı.
    await http()
      .patch(`/v1/me/listings/${listing}`)
      .set('Host', TR)
      .set(auth)
      .send({ title: 'Benim ilanım değil' })
      .expect(404);

    const published = await http()
      .post(`/v1/me/listings/${listing}/publish`)
      .set('Host', TR)
      .set(me)
      .expect(200);
    expect(published.body).toEqual({ status: 'PENDING_REVIEW' });
    await http().get(`/v1/listings/${listing}`).set('Host', TR).expect(404);

    const mod = await moderator('mod@example.com', ['TR']);
    const queue = await http().get('/v1/admin/tr/listings/review').set(bearer(mod)).expect(200);
    expect(queue.body.items).toEqual([
      expect.objectContaining({
        id: listing,
        title: car.title,
        category: { id: CARS, name: 'Otomobil' },
      }),
    ]);
    await http().get('/v1/admin/bg/listings/review').set(bearer(mod)).expect(403);
    await http().post(`/v1/admin/tr/listings/${listing}/approve`).set(bearer(mod)).expect(204);

    const view = await http().get(`/v1/listings/${listing}`).set('Host', TR).expect(200);
    expect(view.body).toMatchObject({
      status: 'ACTIVE',
      title: car.title,
      originalLocale: 'tr',
      category: { id: CARS, listingType: 'VEHICLE', path: [{ id: VEHICLES }, { id: CARS }] },
      price: { amountMinor: 85_000_000, currency: 'TRY' },
      previousPrice: null,
      safePayment: true,
      location: {
        path: [{ name: 'İstanbul' }, { name: 'Kadıköy' }],
        neighborhood: 'Moda',
        approximate: { lat: 40.9869, lng: 29.0367 },
      },
      seller: { id: verified.user.id },
    });
    expect(view.body.attributes).toContainEqual(
      expect.objectContaining({ key: 'brand', value: 'renault', label: 'Renault' }),
    );
    expect(JSON.stringify(view.body)).not.toContain('sellerId');
    // Diğer marketten görünmez.
    await http().get(`/v1/listings/${listing}`).set('Host', BG).expect(404);

    // Fiyat düşüşü yayında kalır ve rozet verir.
    await http()
      .patch(`/v1/me/listings/${listing}`)
      .set('Host', TR)
      .set(me)
      .send({ priceMinor: 82_500_000 })
      .expect(200, { status: 'ACTIVE' });
    const cheaper = await http().get(`/v1/listings/${listing}`).set('Host', TR).expect(200);
    expect(cheaper.body.previousPrice).toEqual({ amountMinor: 85_000_000, currency: 'TRY' });

    // İçerik değişikliği yeniden incelemeye düşer; moderatör gerekçeyle reddeder.
    await http()
      .patch(`/v1/me/listings/${listing}`)
      .set('Host', TR)
      .set(me)
      .send({ title: 'Acil satılık Renault Clio' })
      .expect(200, { status: 'PENDING_REVIEW' });
    const empty = await http()
      .post(`/v1/admin/tr/listings/${listing}/reject`)
      .set(bearer(mod))
      .send({ reason: '  ' })
      .expect(400);
    expect(empty.body.code).toBe('listing.errors.rejectReasonRequired');
    await http()
      .post(`/v1/admin/tr/listings/${listing}/reject`)
      .set(bearer(mod))
      .send({ reason: 'Başlıkta "acil" ifadesi kullanılamaz.' })
      .expect(204);
    const mine = await http()
      .get('/v1/me/listings')
      .query({ status: 'REJECTED' })
      .set('Host', TR)
      .set(me)
      .expect(200);
    expect(mine.body.items).toEqual([
      expect.objectContaining({
        id: listing,
        rejectReason: 'Başlıkta "acil" ifadesi kullanılamaz.',
      }),
    ]);

    await http()
      .patch(`/v1/me/listings/${listing}`)
      .set('Host', TR)
      .set(me)
      .send({ title: 'Sahibinden Renault Clio 1.5 dCi' })
      .expect(200, { status: 'REJECTED' });
    await http().post(`/v1/me/listings/${listing}/publish`).set('Host', TR).set(me).expect(200);
    await http().post(`/v1/admin/tr/listings/${listing}/approve`).set(bearer(mod)).expect(204);

    const events = await h.databases
      .db('TR')
      .listingEvent.findMany({ where: { listingId: listing }, orderBy: { createdAt: 'asc' } });
    expect(events.map((e) => e.toStatus)).toEqual([
      'DRAFT',
      'PENDING_REVIEW',
      'ACTIVE',
      'PENDING_REVIEW',
      'REJECTED',
      'PENDING_REVIEW',
      'ACTIVE',
    ]);
    const audit = await h.databases
      .db('TR')
      .auditLog.findMany({ where: { targetId: listing }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual([
      'listing.approved',
      'listing.rejected',
      'listing.approved',
    ]);
  });

  it('pasif, satıldı, süre dolumu ve yenileme', async () => {
    const seller = await withPhone(h, TR, 'seller@example.com', '+905321234567');
    const me = bearer(seller.accessToken);
    const mod = bearer(await moderator('mod@example.com', ['TR']));
    const create = async () => {
      const res = await http()
        .post('/v1/me/listings')
        .set('Host', TR)
        .set(me)
        .send(car)
        .expect(201);
      const id = res.body.id as string;
      await addPhoto(TR, me, id);
      await http().post(`/v1/me/listings/${id}/publish`).set('Host', TR).set(me).expect(200);
      await http().post(`/v1/admin/tr/listings/${id}/approve`).set(mod).expect(204);
      return id;
    };
    const a = await create();
    const b = await create();

    await http().post(`/v1/me/listings/${a}/deactivate`).set('Host', TR).set(me).expect(200);
    await http().get(`/v1/listings/${a}`).set('Host', TR).expect(404);
    await http().post(`/v1/me/listings/${a}/activate`).set('Host', TR).set(me).expect(200);
    await http().post(`/v1/me/listings/${a}/sold`).set('Host', TR).set(me).expect(200);
    const sold = await http().get(`/v1/listings/${a}`).set('Host', TR).expect(200);
    expect(sold.body.status).toBe('SOLD');
    const frozen = await http()
      .patch(`/v1/me/listings/${a}`)
      .set('Host', TR)
      .set(me)
      .send({ priceMinor: 1 })
      .expect(409);
    expect(frozen.body.code).toBe('listing.errors.invalidTransition');
    await http().delete(`/v1/me/listings/${a}`).set('Host', TR).set(me).expect(409);

    const early = await http()
      .post(`/v1/me/listings/${b}/renew`)
      .set('Host', TR)
      .set(me)
      .expect(409);
    expect(early.body).toMatchObject({ code: 'listing.errors.renewNotYet' });
    expect(early.body.message).toContain('7');

    const db = h.databases.db('TR');
    await db.listing.update({
      where: { id: b },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    expect(await h.app.get(ListingsService).expireDue('TR')).toBe(1);
    const expired = await http().get(`/v1/me/listings/${b}`).set('Host', TR).set(me).expect(200);
    expect(expired.body).toMatchObject({ status: 'EXPIRED', renewCount: 0 });
    await http().post(`/v1/me/listings/${b}/renew`).set('Host', TR).set(me).expect(200, {
      status: 'ACTIVE',
    });
    const renewed = await http().get(`/v1/me/listings/${b}`).set('Host', TR).set(me).expect(200);
    expect(renewed.body.renewCount).toBe(1);
    expect(new Date(renewed.body.expiresAt).getTime()).toBeGreaterThan(
      Date.now() + 29 * 86_400_000,
    );
  });
});

describe('BG marketi ve doğrulama', () => {
  it('BG: e-pin (konumsuz, dijital teslim) ve ayakkabı ilanı EUR ile', async () => {
    const seller = await withPhone(h, BG, 'prodavach@example.bg', '+359888123456');
    const me = bearer(seller.accessToken);
    const epin = await http()
      .post('/v1/me/listings')
      .set('Host', BG)
      .set(me)
      .send({
        categoryId: EPIN,
        title: 'Valorant 1000 VP код',
        description: 'Моментална доставка след плащане, валиден за EU регион.',
        attributes: { deliveryType: 'instant', game: 'valorant', denomination: '1000 VP' },
        priceMinor: 1_099,
        delivery: ['DIGITAL'],
        safePayment: true,
      })
      .expect(201);
    await http()
      .post(`/v1/me/listings/${epin.body.id}/publish`)
      .set('Host', BG)
      .set(me)
      .expect(200);

    const shoes = await http()
      .post('/v1/me/listings')
      .set('Host', BG)
      .set('X-Argus-Locale', 'tr')
      .set(me)
      .send({
        categoryId: SHOES,
        title: 'Nike Air Max 42 numara',
        description: 'İki kez giyildi, kutusuyla birlikte. Sofya içinde elden teslim.',
        attributes: { condition: 'barely-used', size: '42', brand: 'Nike' },
        priceMinor: 6_500,
        delivery: ['PICKUP', 'SHIPPING'],
        placeId: SOFIA,
      })
      .expect(201);
    const mine = await http()
      .get(`/v1/me/listings/${shoes.body.id}`)
      .set('Host', BG)
      .set(me)
      .expect(200);
    expect(mine.body).toMatchObject({
      originalLocale: 'tr',
      price: { amountMinor: 6_500, currency: 'EUR' },
      location: { path: [{ name: 'София (столица)' }, { name: 'Столична' }, { name: 'София' }] },
    });
    // TR konumu BG ilanında kullanılamaz.
    const foreign = await http()
      .patch(`/v1/me/listings/${shoes.body.id}`)
      .set('Host', BG)
      .set(me)
      .send({ placeId: KADIKOY })
      .expect(400);
    expect(foreign.body.code).toBe('listing.errors.placeNotFound');
    // TR'de oturum açmış BG kullanıcısı yok: TR'deki ilan listesi boş.
    const list = await http().get('/v1/me/listings').set('Host', BG).set(me).expect(200);
    expect(list.body.items).toHaveLength(2);
  });

  it('eksik ve hatalı alanlar tek yanıtta; dijital teslim fiziksel üründe reddedilir', async () => {
    const seller = await withPhone(h, TR, 'seller@example.com', '+905321234567');
    const me = bearer(seller.accessToken);
    const unknown = await http()
      .post('/v1/me/listings')
      .set('Host', TR)
      .set(me)
      .send({ categoryId: CARS, title: 'Clio', sellerId: 'x' })
      .expect(400);
    expect(unknown.body.code).toBe('common.errors.validation');
    const bad = await http()
      .post('/v1/me/listings')
      .set('Host', TR)
      .set(me)
      .send({ categoryId: CARS, title: 'Clio', attributes: { year: 1800, brand: 'tesla-x' } })
      .expect(400);
    expect(bad.body.fields.map((f: { field: string }) => f.field).sort()).toEqual([
      'attributes.brand',
      'attributes.year',
    ]);
    const draft = await http()
      .post('/v1/me/listings')
      .set('Host', TR)
      .set(me)
      .send({ ...car, delivery: ['DIGITAL'], placeId: ISTANBUL })
      .expect(201);
    const publish = await http()
      .post(`/v1/me/listings/${draft.body.id}/publish`)
      .set('Host', TR)
      .set(me)
      .expect(400);
    expect(publish.body.fields).toEqual([
      { field: 'delivery', code: 'invalid_value' },
      { field: 'placeId', code: 'invalid_type' },
      { field: 'photos', code: 'too_small' },
    ]);
    await http().delete(`/v1/me/listings/${draft.body.id}`).set('Host', TR).set(me).expect(204);
    await http().get(`/v1/me/listings/${draft.body.id}`).set('Host', TR).set(me).expect(404);
    await http().get('/v1/listings/not-a-uuid').set('Host', TR).expect(404);
  });
});

describe('ilan fotoğrafları', () => {
  it('yükleme → işleme → herkese açık WebP; sıralama, silme ve yeniden inceleme', async () => {
    const seller = await withPhone(h, TR, 'seller@example.com', '+905321234567');
    const me = bearer(seller.accessToken);
    const res = await http().post('/v1/me/listings').set('Host', TR).set(me).send(car).expect(201);
    const id = res.body.id as string;

    const first = await addPhoto(TR, me, id);
    expect(first.status).toBe('DRAFT');
    const second = await addPhoto(TR, me, id);
    const row = await h.databases
      .db('TR')
      .listingPhoto.findUnique({ where: { id: first.photo.id } });
    expect(row).toMatchObject({ status: 'READY', uploadKey: null, width: 1200, height: 900 });
    // Orijinal (konum bilgili) silindi; yalnızca meta verisiz WebP'ler kaldı.
    const keys = [...h.storage.objects.keys()];
    expect(keys.filter((k) => k.startsWith('uploads/'))).toEqual([]);
    expect(keys.filter((k) => k.includes(first.photo.id)).sort()).toEqual(
      [320, 800, 1600]
        .map((size) => `public/listings/tr/${id}/${first.photo.id}-${size}.webp`)
        .sort(),
    );
    for (const key of keys) {
      const meta = await sharp(h.storage.binaries.get(key)).metadata();
      expect(meta.format).toBe('webp');
      expect(meta.exif).toBeUndefined();
    }

    await http()
      .put(`/v1/me/listings/${id}/photos/order`)
      .set('Host', TR)
      .set(me)
      .send({ ids: [second.photo.id, first.photo.id] })
      .expect(204);
    const bad = await http()
      .put(`/v1/me/listings/${id}/photos/order`)
      .set('Host', TR)
      .set(me)
      .send({ ids: [first.photo.id] })
      .expect(400);
    expect(bad.body.code).toBe('listing.errors.photoOrderInvalid');

    await http().post(`/v1/me/listings/${id}/publish`).set('Host', TR).set(me).expect(200);
    const mod = bearer(await moderator('mod@example.com', ['TR']));
    const queue = await http().get('/v1/admin/tr/listings/review').set(mod).expect(200);
    expect(queue.body.items[0].cover).toBe(
      `http://media.test/public/listings/tr/${id}/${second.photo.id}-320.webp`,
    );
    await http().post(`/v1/admin/tr/listings/${id}/approve`).set(mod).expect(204);
    const view = await http().get(`/v1/listings/${id}`).set('Host', TR).expect(200);
    expect(view.body.photos).toEqual([
      {
        id: second.photo.id,
        thumb: `http://media.test/public/listings/tr/${id}/${second.photo.id}-320.webp`,
        medium: `http://media.test/public/listings/tr/${id}/${second.photo.id}-800.webp`,
        large: `http://media.test/public/listings/tr/${id}/${second.photo.id}-1600.webp`,
        width: 1200,
        height: 900,
      },
      expect.objectContaining({ id: first.photo.id }),
    ]);

    // Yayındaki ilandan fotoğraf silinir; son fotoğraf silinemez.
    await http()
      .delete(`/v1/me/listings/${id}/photos/${first.photo.id}`)
      .set('Host', TR)
      .set(me)
      .expect(204);
    expect([...h.storage.objects.keys()].some((k) => k.includes(first.photo.id))).toBe(false);
    const last = await http()
      .delete(`/v1/me/listings/${id}/photos/${second.photo.id}`)
      .set('Host', TR)
      .set(me)
      .expect(409);
    expect(last.body.code).toBe('listing.errors.photosRequired');
    expect(last.body.message).toBe('En az 1 fotoğraf ekleyin.');

    // Yeni fotoğraf elle incelemede ilanı yeniden onaya düşürür.
    const third = await addPhoto(TR, me, id);
    expect(third.status).toBe('PENDING_REVIEW');
    await http().get(`/v1/listings/${id}`).set('Host', TR).expect(404);
  });

  it('tür, boyut, başkasının ilanı ve işlenemeyen dosya', async () => {
    const seller = await withPhone(h, BG, 'prodavach@example.bg', '+359888123456');
    const me = bearer(seller.accessToken);
    const res = await http()
      .post('/v1/me/listings')
      .set('Host', BG)
      .set(me)
      .send({ categoryId: SHOES, title: 'Nike Air Max' })
      .expect(201);
    const id = res.body.id as string;
    const heic = await http()
      .post(`/v1/me/listings/${id}/photos/upload-url`)
      .set('Host', BG)
      .set(me)
      .send({ contentType: 'image/heic', size: 1000 })
      .expect(400);
    expect(heic.body.code).toBe('common.errors.validation');
    const big = await http()
      .post(`/v1/me/listings/${id}/photos/upload-url`)
      .set('Host', BG)
      .set(me)
      .send({ contentType: 'image/jpeg', size: 16 * 1024 * 1024 })
      .expect(400);
    expect(big.body).toMatchObject({
      code: 'listing.errors.photoTooLarge',
      message: 'Снимката може да е най-много 15 MB.',
    });

    const other = await withPhone(h, BG, 'drug@example.bg', '+359888123457');
    await http()
      .post(`/v1/me/listings/${id}/photos/upload-url`)
      .set('Host', BG)
      .set(bearer(other.accessToken))
      .send({ contentType: 'image/jpeg', size: 1000 })
      .expect(404);

    // Beyan JPEG, içerik metin: işleyici reddeder, sahibi nedenini görür.
    const ticket = await http()
      .post(`/v1/me/listings/${id}/photos/upload-url`)
      .set('Host', BG)
      .set(me)
      .send({ contentType: 'image/jpeg', size: 20 })
      .expect(200);
    h.storage.upload(ticket.body.key, Buffer.from('<html>не е снимка</html>'), 'image/jpeg');
    const registered = await http()
      .post(`/v1/me/listings/${id}/photos`)
      .set('Host', BG)
      .set(me)
      .send({ key: ticket.body.key })
      .expect(202);
    await h.app.get(PhotoProcessor).process('BG', registered.body.photo.id);
    const own = await http().get(`/v1/me/listings/${id}`).set('Host', BG).set(me).expect(200);
    expect(own.body.photos).toEqual([
      { id: registered.body.photo.id, status: 'FAILED', failReason: 'unreadable' },
    ]);
    const missing = await http()
      .post(`/v1/me/listings/${id}/photos`)
      .set('Host', BG)
      .set(me)
      .send({ key: `uploads/listings/bg/${id}/0193a5b2-7c1e-7f00-8a00-000000000000` })
      .expect(422);
    expect(missing.body.code).toBe('listing.errors.photoMissing');
  });
});
