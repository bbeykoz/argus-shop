import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { PriceDropService } from '../src/favorites/price-drops.service.js';
import { PlacesService, placeId } from '../src/places/places.service.js';
import { signedUp, staffSession, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 2e-2 uçtan uca: herkese açık listeler (kategori alt ağacı, yer, fiyat, sıralama), benzer
 * ilanlar, satıcının ilanları, favoriler ve listeleri, fiyat düşüşü özeti, kayıtlı aramalar ve
 * şikâyet eşiği.
 */
const TR = 'tr.localhost';
const BG = 'bg.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');
const MEN = stableId('category:fashion.men.tops.tshirts');
const ISTANBUL = placeId('TR', '34');
const KADIKOY = placeId('TR', '34-kadikoy');

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const uuid = (session: Session) => session.user.id.replace(/^[a-z]{2}_/, '');

beforeAll(async () => {
  h = await createHarness();
  for (const market of ['TR', 'BG'] as const) {
    await h.app.get(CatalogSeeder).seed(market);
    await h.app.get(PlacesService).import(market);
  }
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

let order = 0;
/** Yayındaki ilan (doğrudan veritabanına: liste uçları doğrulamadan bağımsız sınanır). */
async function listing(
  seller: Session,
  data: {
    title?: string;
    categoryId?: string;
    priceMinor?: number | null;
    placeId?: string | null;
    status?: 'ACTIVE' | 'PASSIVE' | 'SOLD' | 'DRAFT';
    market?: 'TR' | 'BG';
  } = {},
) {
  const market = data.market ?? 'TR';
  order += 1;
  const row = await h.databases.db(market).listing.create({
    data: {
      id: randomUUID(),
      sellerId: uuid(seller),
      categoryId: data.categoryId ?? SHOES,
      status: data.status ?? 'ACTIVE',
      title: data.title ?? `Az kullanılmış spor ayakkabı ${order}`,
      description: 'Bir kez giyildi, kutusuyla birlikte gönderilir.',
      originalLocale: market === 'TR' ? 'tr' : 'bg',
      priceMinor: data.priceMinor === null ? null : BigInt(data.priceMinor ?? 100_000),
      currency: market === 'TR' ? 'TRY' : 'EUR',
      placeId: data.placeId === undefined ? KADIKOY : data.placeId,
      publishedAt: new Date(Date.now() - 1000 * (100 - order)),
    },
  });
  return row.id;
}

describe('herkese açık listeler', () => {
  it('ilan sayfasında slug; benzer ilanlar ve satıcının ilanları', async () => {
    const seller = await signedUp(h, TR, 'satici@example.com');
    const other = await signedUp(h, TR, 'diger@example.com');
    const main = await listing(seller, { title: 'Siyah deri bot' });
    const sibling = await listing(other);
    const tshirt = await listing(seller, { categoryId: MEN });
    await listing(seller, { status: 'SOLD' });

    const view = await http().get(`/v1/listings/${main}`).set('Host', TR).expect(200);
    expect(view.body.slug).toBe('siyah-deri-bot');
    const similar = await http().get(`/v1/listings/${main}/similar`).set('Host', TR).expect(200);
    // Aynı kategorideki önce; satırı doldurmadığı için üst kategoriden (moda) tamamlanır.
    expect(similar.body.map((i: { id: string }) => i.id)).toEqual([sibling, tshirt]);

    const own = await http()
      .get(`/v1/users/${seller.user.id}/listings`)
      .set('Host', BG)
      .expect(200);
    // Profil gibi: kimlik marketi taşır, diğer marketten de görüntülenir. Satılan ilan listede yok.
    expect(own.body.items).toHaveLength(2);
    await http().get('/v1/users/xx_1/listings').set('Host', TR).expect(404);

    await h.databases.db('TR').user.update({
      where: { id: uuid(seller) },
      data: { status: 'SUSPENDED' },
    });
    const hidden = await http().get(`/v1/users/${seller.user.id}/listings`).set('Host', TR);
    expect(hidden.body.items).toEqual([]);
  });
});

describe('favoriler', () => {
  it('ekle, listele, listeye taşı, bildirim, çıkar; kendi ilanı ve yayında olmayan eklenemez', async () => {
    const seller = await signedUp(h, TR, 'satici@example.com');
    const buyer = await signedUp(h, TR, 'alici@example.com');
    const a = await listing(seller, { priceMinor: 100_000 });
    const b = await listing(seller);
    const draft = await listing(seller, { status: 'DRAFT' });
    const me = bearer(buyer);

    await http().put(`/v1/me/favorites/${a}`).set('Host', TR).set(me).send({}).expect(200);
    await http().put(`/v1/me/favorites/${a}`).set('Host', TR).set(me).send({}).expect(200);
    await http().put(`/v1/me/favorites/${b}`).set('Host', TR).set(me).send({}).expect(200);
    await http().put(`/v1/me/favorites/${draft}`).set('Host', TR).set(me).send({}).expect(404);
    const own = await http()
      .put(`/v1/me/favorites/${a}`)
      .set('Host', TR)
      .set(bearer(seller))
      .send({})
      .expect(409);
    expect(own.body.code).toBe('listing.favorites.errors.ownListing');

    const list = await http()
      .post('/v1/me/favorite-lists')
      .set('Host', TR)
      .set(me)
      .send({ name: '  Ayakkabılar ' })
      .expect(201);
    expect(list.body).toMatchObject({ name: 'Ayakkabılar', count: 0 });
    const duplicate = await http()
      .post('/v1/me/favorite-lists')
      .set('Host', TR)
      .set(me)
      .send({ name: 'Ayakkabılar' })
      .expect(409);
    expect(duplicate.body.fields).toEqual([{ field: 'name', code: 'duplicate' }]);

    await http()
      .patch(`/v1/me/favorites/${a}`)
      .set('Host', TR)
      .set(me)
      .send({ listId: list.body.id, notify: false })
      .expect(204);
    const lists = await http().get('/v1/me/favorite-lists').set('Host', TR).set(me).expect(200);
    expect(lists.body).toEqual({
      items: [{ id: list.body.id, name: 'Ayakkabılar', count: 1 }],
      unlisted: 1,
    });
    const inList = await http()
      .get('/v1/me/favorites')
      .query({ list: list.body.id })
      .set('Host', TR)
      .set(me)
      .expect(200);
    expect(inList.body.items).toEqual([
      expect.objectContaining({
        listingId: a,
        notify: false,
        priceAtSave: { amountMinor: 100_000, currency: 'TRY' },
        listing: expect.objectContaining({ id: a }),
      }),
    ]);

    const ids = await http()
      .get('/v1/me/favorites/ids')
      .query({ ids: `${a},${draft}` })
      .set('Host', TR)
      .set(me)
      .expect(200);
    expect(ids.body).toEqual({ ids: [a] });

    // Yayından kalkan ilan listede kalır ama içeriği gösterilmez.
    await h.databases.db('TR').listing.update({ where: { id: b }, data: { status: 'PASSIVE' } });
    const all = await http().get('/v1/me/favorites').set('Host', TR).set(me).expect(200);
    expect(all.body.items.map((i: { listing: unknown }) => i.listing === null)).toEqual([
      true,
      false,
    ]);

    // Not, arama ve süzgeç (ADR-0146); yayında olmayanın notu da aranır.
    await http()
      .patch(`/v1/me/favorites/${a}`)
      .set('Host', TR)
      .set(me)
      .send({ note: '  Pazarlık payı var ' })
      .expect(204);
    const one = await http().get(`/v1/me/favorites/${a}`).set('Host', TR).set(me).expect(200);
    expect(one.body).toEqual({ favorite: true, note: 'Pazarlık payı var' });
    const noted = async (query: Record<string, string>) => {
      const res = await http()
        .get('/v1/me/favorites')
        .query(query)
        .set('Host', TR)
        .set(me)
        .expect(200);
      return (res.body.items as { listingId: string }[]).map((i) => i.listingId);
    };
    expect(await noted({ q: 'PAZARLIK' })).toEqual([a]);
    expect(await noted({ show: 'gone' })).toEqual([b]);
    expect(await noted({ sort: 'priceAsc' })).toEqual([a, b]);

    // Liste silinince favori listesiz kalır.
    await http()
      .delete(`/v1/me/favorite-lists/${list.body.id}`)
      .set('Host', TR)
      .set(me)
      .expect(204);
    const unlisted = await http()
      .get('/v1/me/favorites')
      .query({ list: 'none' })
      .set('Host', TR)
      .set(me)
      .expect(200);
    expect(unlisted.body.items).toHaveLength(2);
    await http().delete(`/v1/me/favorites/${a}`).set('Host', TR).set(me).expect(204);
    await http().delete(`/v1/me/favorites/${a}`).set('Host', TR).set(me).expect(204);
    await http().get('/v1/me/favorites').set('Host', TR).expect(401);
  });

  it('fiyat düşüşü özeti: kullanıcı başına tek e-posta, aynı düşüş tekrar bildirilmez', async () => {
    const seller = await signedUp(h, TR, 'satici@example.com');
    const buyer = await signedUp(h, TR, 'alici@example.com');
    const quiet = await signedUp(h, TR, 'sessiz@example.com');
    const a = await listing(seller, { title: 'Beyaz spor ayakkabı', priceMinor: 100_000 });
    const b = await listing(seller, { priceMinor: 50_000 });
    for (const id of [a, b]) {
      await http().put(`/v1/me/favorites/${id}`).set('Host', TR).set(bearer(buyer)).send({});
    }
    await http().put(`/v1/me/favorites/${a}`).set('Host', TR).set(bearer(quiet)).send({});
    await http()
      .put('/v1/me/favorites/notify')
      .set('Host', TR)
      .set(bearer(quiet))
      .send({ notify: false })
      .expect(204);

    const db = h.databases.db('TR');
    await db.listing.update({ where: { id: a }, data: { priceMinor: 80_000n } });
    await db.listing.update({ where: { id: b }, data: { priceMinor: 60_000n } });
    const drops = h.app.get(PriceDropService);
    h.mail.sent.length = 0;
    expect(await drops.digest('TR')).toBe(1);
    await h.deliverNotifications();
    expect(h.mail.sent.map((m) => m.to)).toEqual(['alici@example.com']);
    const mail = h.mail.sent[0]!;
    expect(mail.subject).toBe('Favorilerinizde fiyat düştü');
    expect(mail.text).toContain('Beyaz spor ayakkabı: ₺1.000,00 → ₺800,00');
    expect(mail.text).toContain(`/tr/ilan/beyaz-spor-ayakkabi-${a}`);
    expect(mail.text).toContain('/tr/hesabim/favoriler');

    expect(await drops.digest('TR')).toBe(0);
    await db.listing.update({ where: { id: a }, data: { priceMinor: 90_000n } });
    expect(await drops.digest('TR')).toBe(0);
    await db.listing.update({ where: { id: a }, data: { priceMinor: 70_000n } });
    expect(await drops.digest('TR')).toBe(1);
  });
});

describe('adres defteri', () => {
  it('ekle, varsayılan yap, düzenle, sil; başkasının adresi bulunamaz', async () => {
    const me = bearer(await signedUp(h, TR, 'adresli@example.com'));
    const other = bearer(await signedUp(h, TR, 'baskasi@example.com'));
    const body = (line: string, label: string) => ({
      label,
      address: {
        kind: 'ADDRESS',
        fullName: 'Ali Veli',
        phone: '0532 765 43 21',
        placeId: KADIKOY,
        line,
      },
    });
    const add = async (line: string, label: string) =>
      (
        await http()
          .post('/v1/me/addresses')
          .set('Host', TR)
          .set(me)
          .send(body(line, label))
          .expect(201)
      ).body as { id: string };
    const home = await add('Bahariye Cad. No: 5', 'Ev');
    const work = await add('Moda Cad. No: 12', 'İş');
    expect((await add('Moda Cad. No: 12', 'Yine iş')).id).toBe(work.id);

    const list = async () =>
      (await http().get('/v1/me/addresses').set('Host', TR).set(me).expect(200)).body;
    expect(await list()).toMatchObject({
      max: 10,
      items: [
        {
          id: home.id,
          label: 'Ev',
          isDefault: true,
          regionId: ISTANBUL,
          address: { phone: '+905327654321', line: 'Bahariye Cad. No: 5' },
        },
        { id: work.id, isDefault: false },
      ],
    });
    const stored = await h.databases.db('TR').savedAddress.findMany();
    expect(JSON.stringify(stored)).not.toContain('Bahariye');

    const at = (id: string, path = '') => `/v1/me/addresses/${id}${path}`;
    await http().post(at(work.id, '/default')).set('Host', TR).set(me).expect(204);
    await http()
      .put(at(home.id))
      .set('Host', TR)
      .set(me)
      .send(body('Bahariye Cad. No: 7', 'Ev'))
      .expect(200);
    expect((await list()).items.map((i: { id: string }) => i.id)).toEqual([work.id, home.id]);

    await http().delete(at(home.id)).set('Host', TR).set(other).expect(404);
    await http().delete(at(work.id)).set('Host', TR).set(me).expect(204);
    expect((await list()).items).toMatchObject([
      { id: home.id, isDefault: true, address: { line: 'Bahariye Cad. No: 7' } },
    ]);
    await http()
      .post('/v1/me/addresses')
      .set('Host', TR)
      .set(me)
      .send({ address: { ...body('Kısa yol 1', 'x').address, placeId: randomUUID() } })
      .expect(400);
  });
});

describe('kayıtlı aramalar', () => {
  it('oluştur, listele, yeniden adlandır, sil; geçersiz kategori ve filtre reddedilir', async () => {
    const user = await signedUp(h, TR, 'arayan@example.com');
    const me = bearer(user);
    const created = await http()
      .post('/v1/me/saved-searches')
      .set('Host', TR)
      .set(me)
      .send({
        name: 'Ucuz ayakkabılar',
        categoryId: SHOES,
        filters: { placeId: ISTANBUL, priceMax: 100_000, sort: 'priceAsc' },
      })
      .expect(201);
    await http()
      .post('/v1/me/saved-searches')
      .set('Host', TR)
      .set(me)
      .send({ name: 'x', categoryId: randomUUID() })
      .expect(400);
    const bad = await http()
      .post('/v1/me/saved-searches')
      .set('Host', TR)
      .set(me)
      .send({ name: 'x', filters: { where: 'drop table' } })
      .expect(400);
    expect(bad.body.fields[0].field).toBe('filters');

    await http()
      .patch(`/v1/me/saved-searches/${created.body.id}`)
      .set('Host', TR)
      .set(me)
      .send({ name: 'Ayakkabı', notify: false })
      .expect(204);
    const list = await http().get('/v1/me/saved-searches').set('Host', BG).set(me).expect(200);
    expect(list.body.items).toEqual([
      expect.objectContaining({
        name: 'Ayakkabı',
        notify: false,
        category: expect.objectContaining({ id: SHOES, slug: expect.any(String) }),
        filters: { placeId: ISTANBUL, priceMax: 100_000, sort: 'priceAsc' },
      }),
    ]);
    const other = await signedUp(h, TR, 'baska@example.com');
    await http()
      .patch(`/v1/me/saved-searches/${created.body.id}`)
      .set('Host', TR)
      .set(bearer(other))
      .send({ notify: true })
      .expect(404);
    await http()
      .delete(`/v1/me/saved-searches/${created.body.id}`)
      .set('Host', TR)
      .set(me)
      .expect(204);
    const empty = await http().get('/v1/me/saved-searches').set('Host', TR).set(me).expect(200);
    expect(empty.body.items).toEqual([]);
  });
});

describe('şikâyetler', () => {
  it('eşikte işaret; moderatör kuyruğu ve kararı; reddetme açık şikâyetleri kapatır', async () => {
    const seller = await signedUp(h, TR, 'satici@example.com');
    const target = await listing(seller, { title: 'Şüpheli ucuz telefon' });
    const reporters: Session[] = [];
    for (const name of ['a', 'b', 'c']) {
      reporters.push(await signedUp(h, TR, `${name}@example.com`));
    }
    const report = (session: Session, body: object) =>
      http().post(`/v1/listings/${target}/reports`).set('Host', TR).set(bearer(session)).send(body);

    const noNote = await report(reporters[0]!, { reason: 'OTHER', note: '   ' }).expect(400);
    expect(noNote.body.code).toBe('listing.reports.errors.noteRequired');
    await report(seller, { reason: 'FRAUD' }).expect(409);
    await report(reporters[0]!, { reason: 'FRAUD', note: 'IBAN istiyor' }).expect(204);
    const again = await report(reporters[0]!, { reason: 'FRAUD' }).expect(409);
    expect(again.body.code).toBe('listing.reports.errors.alreadyReported');
    await report(reporters[1]!, { reason: 'FRAUD' }).expect(204);

    const db = h.databases.db('TR');
    expect((await db.listing.findUniqueOrThrow({ where: { id: target } })).openFlags).toBe(0);
    await report(reporters[2]!, { reason: 'PROHIBITED' }).expect(204);
    // Eşik (3): ilan işaretlenir ama yayında kalır.
    const flagged = await db.listing.findUniqueOrThrow({ where: { id: target } });
    expect(flagged).toMatchObject({ status: 'ACTIVE', openFlags: 1 });
    expect(await db.listingFlag.count({ where: { listingId: target, source: 'REPORT' } })).toBe(1);

    const mod = {
      Authorization: `Bearer ${await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR'])}`,
    };
    // Yönetim paneli menüsü rolleri ve marketleri /v1/me'den okur.
    expect((await http().get('/v1/me').set(mod).expect(200)).body).toMatchObject({
      staffRoles: ['MODERATOR'],
      staffMarkets: ['TR'],
    });
    const queue = await http().get('/v1/admin/tr/reports').set(mod).expect(200);
    expect(queue.body.items).toEqual([
      expect.objectContaining({
        openReports: 3,
        reasons: { FRAUD: 2, PROHIBITED: 1 },
        listing: expect.objectContaining({ id: target }),
      }),
    ]);
    const detail = await http().get(`/v1/admin/tr/reports/listings/${target}`).set(mod).expect(200);
    expect(detail.body.items.map((r: { note: string | null }) => r.note)).toContain('IBAN istiyor');
    await http().get('/v1/admin/bg/reports').set(mod).expect(403);

    const resolved = await http()
      .post(`/v1/admin/tr/reports/listings/${target}/resolve`)
      .set(mod)
      .send({ decision: 'DISMISSED' })
      .expect(200);
    expect(resolved.body).toEqual({ resolved: 3 });
    expect((await db.listing.findUniqueOrThrow({ where: { id: target } })).openFlags).toBe(0);
    await http()
      .post(`/v1/admin/tr/reports/listings/${target}/resolve`)
      .set(mod)
      .send({ decision: 'DISMISSED' })
      .expect(404);

    // Kapanan şikâyetten sonra aynı kullanıcı yeniden şikâyet edebilir; ret açık olanı kapatır.
    await report(reporters[0]!, { reason: 'FRAUD' }).expect(204);
    await http()
      .post(`/v1/admin/tr/listings/${target}/reject`)
      .set(mod)
      .send({ code: 'MISLEADING' })
      .expect(204);
    expect(await db.listingReport.count({ where: { listingId: target, status: 'OPEN' } })).toBe(0);
    expect(await db.listingReport.count({ where: { status: 'ACTIONED' } })).toBe(1);
    await report(reporters[1]!, { reason: 'FRAUD' }).expect(404);
  });
});
