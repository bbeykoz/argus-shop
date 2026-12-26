import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { PhotoProcessor } from '../src/listings/photo-processor.service.js';
import { ModerationRulesService } from '../src/moderation/moderation-rules.service.js';
import { PlacesService, placeId } from '../src/places/places.service.js';
import { staffSession, withPhone } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 2d uçtan uca (ADR-0014): market ayarındaki otomatik inceleme, metin taraması, fotoğraf
 * yazısı (gerçek OCR), kopya fotoğraf (gerçek Hamming sorgusu), inceleme kuyruğu ve kural yönetimi.
 */
const TR = 'tr.localhost';
const CARS = stableId('category:vehicles.cars');
const KADIKOY = placeId('TR', '34-kadikoy');

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
  // Ortam değişkeni yok: inceleme modu market ayarından (auto).
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
  await h.app.get(PlacesService).import('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
  await h.app.get(ModerationRulesService).seed('TR');
});

const car = (over: Record<string, unknown> = {}) => ({
  categoryId: CARS,
  title: 'Sahibinden temiz Renault Clio',
  description: 'Bakımları yetkili serviste yapıldı, boyasız, değişensiz. Takas düşünülmez.',
  attributes: {
    brand: 'renault',
    series: 'renault-clio',
    year: 2019,
    km: 64_000,
    fuel: 'diesel',
    gear: 'manual',
    body: 'hatchback',
  },
  priceMinor: 85_000_000,
  delivery: [],
  placeId: KADIKOY,
  ...over,
});

/** Desenli (karşılaştırılabilir özetli) fotoğraf. */
const pattern = () =>
  sharp({
    create: { width: 1200, height: 900, channels: 3, background: '#ddd' },
  })
    .composite([
      {
        input: Buffer.from(
          '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="900">' +
            '<rect x="0" y="0" width="600" height="450" fill="#123"/>' +
            '<rect x="600" y="450" width="600" height="450" fill="#456"/>' +
            '<circle cx="900" cy="200" r="150" fill="#a33"/></svg>',
        ),
      },
    ])
    .jpeg()
    .toBuffer();

async function seller(email: string, phone: string) {
  return bearer((await withPhone(h, TR, email, phone)).accessToken);
}

async function draft(auth: Record<string, string>, over: Record<string, unknown> = {}) {
  const res = await http().post('/v1/me/listings').set('Host', TR).set(auth).send(car(over));
  expect(res.status).toBe(201);
  return res.body.id as string;
}

async function addPhoto(auth: Record<string, string>, listingId: string, body: Buffer) {
  const contentType = body[0] === 0x89 ? 'image/png' : 'image/jpeg';
  const ticket = await http()
    .post(`/v1/me/listings/${listingId}/photos/upload-url`)
    .set('Host', TR)
    .set(auth)
    .send({ contentType, size: body.length })
    .expect(200);
  h.storage.upload(ticket.body.key, body, contentType);
  const registered = await http()
    .post(`/v1/me/listings/${listingId}/photos`)
    .set('Host', TR)
    .set(auth)
    .send({ key: ticket.body.key })
    .expect(202);
  const id = registered.body.photo.id as string;
  const result = await h.app.get(PhotoProcessor).process('TR', id);
  return { id, result };
}

const publish = (auth: Record<string, string>, id: string) =>
  http().post(`/v1/me/listings/${id}/publish`).set('Host', TR).set(auth);

describe('otomatik moderasyon', () => {
  it('temiz ilan doğrudan yayında; iletişim bilgisi ve yasaklı ifade engellenir', async () => {
    const me = await seller('seller@example.com', '+905321234567');
    const clean = await draft(me);
    await addPhoto(me, clean, await pattern());
    await publish(me, clean).expect(200, { status: 'ACTIVE' });

    const phone = await draft(me, {
      description: 'Bakımları yapıldı. Detay için WhatsApp: 0532 765 43 21, akşam arayın.',
    });
    await addPhoto(me, phone, await pattern());
    const blocked = await publish(me, phone).set('Accept-Language', 'tr').expect(400);
    expect(blocked.body.code).toBe('listing.errors.contactInfo');
    expect(blocked.body.message).toContain('Telefon numarası ilanda paylaşılamaz');
    expect(blocked.body.fields).toEqual([{ field: 'description', code: 'contact_info' }]);

    const drugs = await draft(me, { title: 'Renault Clio, bagajda k.o.k.a.i.n yok' });
    await addPhoto(me, drugs, await pattern());
    const prohibited = await publish(me, drugs).set('Accept-Language', 'en').expect(400);
    expect(prohibited.body.code).toBe('listing.errors.prohibited');
    expect(prohibited.body.message).toContain('(drugs)');
    expect(prohibited.body.message).not.toMatch(/kokain/i);
  });

  it('şüpheli ifade incelemeye düşer; moderatör işaretlerle görür ve onaylar', async () => {
    const me = await seller('seller@example.com', '+905321234567');
    const mod = bearer(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    const id = await draft(me, {
      description: 'Bakımlı araç. Torpidoda kurusıkı tabanca maketi var, hediye edilir.',
    });
    await addPhoto(me, id, await pattern());
    await publish(me, id).expect(200, { status: 'PENDING_REVIEW' });

    const queue = await http()
      .get('/v1/admin/tr/listings/review?flagged=true')
      .set(mod)
      .expect(200);
    expect(queue.body.items).toEqual([
      expect.objectContaining({
        id,
        openFlags: 2,
        flags: [{ source: 'TEXT', code: 'WEAPONS' }],
      }),
    ]);
    const detail = await http().get(`/v1/admin/tr/listings/${id}`).set(mod).expect(200);
    expect(detail.body.flags).toHaveLength(2);
    expect(detail.body.flags[0]).toMatchObject({ field: 'description', resolution: null });

    await http().post(`/v1/admin/tr/listings/${id}/approve`).set(mod).expect(204);
    const live = await http().get(`/v1/listings/${id}`).set('Host', TR).expect(200);
    expect(live.body.status).toBe('ACTIVE');
    const flags = await h.databases.db('TR').listingFlag.findMany({ where: { listingId: id } });
    expect(flags.every((f) => f.resolution === 'APPROVED' && f.resolvedAt)).toBe(true);
  });

  it('fotoğraf yazısı: telefon fotoğrafı reddettirir, şüpheli yazı işaretler (gerçek OCR)', async () => {
    const me = await seller('seller@example.com', '+905321234567');
    const id = await draft(me);
    const fixture = (name: string) => readFile(new URL(`./fixtures/${name}`, import.meta.url));
    const phone = await addPhoto(me, id, await fixture('ocr-phone.png'));
    expect(phone.result).toBe('rejected');
    const own = await http().get(`/v1/me/listings/${id}`).set('Host', TR).set(me).expect(200);
    expect(own.body.photos).toEqual([
      { id: phone.id, status: 'FAILED', failReason: 'contact_info' },
    ]);
    expect([...h.storage.objects.keys()].filter((k) => k.startsWith('public/'))).toEqual([]);

    const term = await addPhoto(me, id, await fixture('ocr-term.png'));
    expect(term.result).toBe('ready');
    await publish(me, id).expect(200, { status: 'PENDING_REVIEW' });
    const [flag] = await h.databases.db('TR').listingFlag.findMany({ where: { listingId: id } });
    expect(flag).toMatchObject({ source: 'PHOTO_TEXT', code: 'COUNTERFEIT', photoId: term.id });
  });

  it('başka satıcının fotoğrafı kopya olarak işaretlenir; moderatör kaldırır', async () => {
    const first = await seller('first@example.com', '+905321234567');
    const second = await seller('second@example.com', '+905331234567');
    const mod = bearer(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    const original = await draft(first);
    await addPhoto(first, original, await pattern());
    await publish(first, original).expect(200, { status: 'ACTIVE' });

    // Aynı fotoğraf yeniden sıkıştırılmış ve küçültülmüş olarak.
    const copy = await sharp(await pattern())
      .resize(1000)
      .jpeg({ quality: 60 })
      .toBuffer();
    const stolen = await draft(second);
    const photo = await addPhoto(second, stolen, copy);
    // Satıcının kendi ilanındaki aynı fotoğraf kopya sayılmaz.
    const again = await draft(first);
    await addPhoto(first, again, await pattern());
    await publish(first, again).expect(200, { status: 'ACTIVE' });

    await publish(second, stolen).expect(200, { status: 'PENDING_REVIEW' });
    const [flag] = await h.databases
      .db('TR')
      .listingFlag.findMany({ where: { listingId: stolen } });
    expect(flag).toMatchObject({
      source: 'DUPLICATE_PHOTO',
      code: 'DUPLICATE',
      photoId: photo.id,
      relatedListingId: original,
    });

    await http().delete(`/v1/admin/tr/listings/${stolen}/photos/${photo.id}`).set(mod).expect(204);
    const approve = await http().post(`/v1/admin/tr/listings/${stolen}/approve`).set(mod);
    expect(approve.status).toBe(409);
    expect(approve.body.code).toBe('listing.errors.photosBelowMinimum');
    await http()
      .post(`/v1/admin/tr/listings/${stolen}/reject`)
      .set(mod)
      .send({ code: 'DUPLICATE' })
      .expect(204);
    const mine = await http()
      .get('/v1/me/listings')
      .query({ status: 'REJECTED' })
      .set('Host', TR)
      .set(second)
      .expect(200);
    expect(mine.body.items).toEqual([
      expect.objectContaining({ id: stolen, rejectCode: 'DUPLICATE', rejectReason: null }),
    ]);
  });
});

describe('kural yönetimi', () => {
  it('yalnızca ADMIN; ekleme, deneme, kapatma ve yayına etkisi', async () => {
    const mod = bearer(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    const admin = bearer(await staffSession(h, 'admin@example.com', ['ADMIN'], ['TR']));
    await http().get('/v1/admin/tr/moderation/rules').set(mod).expect(403);

    const listed = await http()
      .get('/v1/admin/tr/moderation/rules')
      .query({ reason: 'ALCOHOL', q: 'rakı' })
      .set(admin)
      .expect(200);
    // Katlanmış biçimde arama: "rakı" Bulgarca "ракия"yı (rakia) da bulur.
    expect(listed.body.items.map((r: { term: string }) => r.term).sort()).toEqual([
      'rakı',
      'ракия',
    ]);
    expect(listed.body.items[0]).toMatchObject({ wholeWord: true, action: 'REVIEW' });

    const created = await http()
      .post('/v1/admin/tr/moderation/rules')
      .set(admin)
      .send({ term: 'Yedek Anahtar Kopyalama', locale: 'tr', action: 'BLOCK', reason: 'OTHER' })
      .expect(201);
    await http()
      .post('/v1/admin/tr/moderation/rules')
      .set(admin)
      .send({ term: 'yedek anahtar kopyalama', action: 'REVIEW', reason: 'OTHER' })
      .expect(409);
    const tried = await http()
      .post('/v1/admin/tr/moderation/rules/test')
      .set(admin)
      .send({ text: 'Yedek anahtar kopyalamaları yapılır', locale: 'tr' })
      .expect(200);
    expect(tried.body).toEqual({
      contacts: [],
      terms: [expect.objectContaining({ ruleId: created.body.id, action: 'BLOCK' })],
    });

    const me = await seller('seller@example.com', '+905321234567');
    const id = await draft(me, { title: 'Renault Clio, yedek anahtar kopyalama hediye' });
    await addPhoto(me, id, await pattern());
    await publish(me, id).expect(400);
    await http()
      .patch(`/v1/admin/tr/moderation/rules/${created.body.id}`)
      .set(admin)
      .send({ active: false })
      .expect(204);
    await publish(me, id).expect(200, { status: 'ACTIVE' });

    await http().delete(`/v1/admin/tr/moderation/rules/${created.body.id}`).set(admin).expect(204);
    const audit = await h.databases
      .db('TR')
      .auditLog.findMany({ where: { targetId: created.body.id }, orderBy: { createdAt: 'asc' } });
    expect(audit.map((a) => a.action)).toEqual([
      'moderation.rule_created',
      'moderation.rule_updated',
      'moderation.rule_deleted',
    ]);
  });
});
