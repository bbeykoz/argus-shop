import { decodeId } from '@argus/types';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { PrivacyJobs } from '../src/privacy/privacy-jobs.service.js';
import { signedUp, staffSession, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Rakip farkı 6 (ADR-0134): alım ilanı ve satıcının önerisi. Hak, sınır, bildirim, şikâyet,
 * moderasyon ve hesap silme (gerçek veritabanı).
 */
const TR = 'tr.localhost';
const BG = 'bg.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');
const BOOTS = stableId('category:fashion.shoes.women.boots');

let h: Harness;
let buyer: Session;
let seller: Session;
const db = () => h.databases.db('TR');
const uuid = (session: Session) => decodeId(session.user.id)!.uuid;

const call = (
  method: 'get' | 'post' | 'put' | 'delete',
  path: string,
  token?: Session | string,
  body?: object,
  host = TR,
) => {
  const req = request(h.app.getHttpServer())[method](path).set('Host', host);
  if (token) {
    req.set('Authorization', `Bearer ${typeof token === 'string' ? token : token.accessToken}`);
  }
  return body ? req.send(body) : req;
};
const WANTED = {
  categoryId: SHOES,
  title: 'Beyaz spor ayakkabı, 38 numara',
  description: 'Az giyilmiş olabilir.',
  budgetMinor: 150_000,
};
const create = async (session = buyer, patch: object = {}) =>
  (await call('post', '/v1/buy-requests', session, { ...WANTED, ...patch }).expect(201)).body
    .id as string;
const list = async (query = '') =>
  (await call('get', `/v1/buy-requests${query}`).expect(200)).body as {
    total: number;
    roots: Record<string, number>;
    items: { id: string; offerCount: number }[];
  };
const listing = async (sellerId: string, title: string, categoryId = SHOES) =>
  (
    await db().listing.create({
      data: {
        sellerId,
        categoryId,
        title,
        description: 'Açıklama metni en az birkaç kelime içerir.',
        originalLocale: 'tr',
        currency: 'TRY',
        priceMinor: 120_000n,
        status: 'ACTIVE',
        publishedAt: new Date(),
      },
    })
  ).id;
const notified = (session: Session, type: string) =>
  db().notification.count({ where: { userId: uuid(session), type } });

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
  buyer = await withPhone(h, TR, 'alici@example.com', '+905321234568');
  seller = await withPhone(h, TR, 'satici@example.com', '+905321234567');
});

describe('Alım ilanı', () => {
  it('yayınlanır, kategori ağacında süzülür, ad kısaltılır, sahibi kapatır', async () => {
    const id = await create();
    const page = await list();
    expect(page).toMatchObject({ total: 1, items: [{ id, offerCount: 0 }] });
    const root = stableId('category:fashion');
    expect(page.roots).toEqual({ [root]: 1 });
    expect((await list(`?category=${root}`)).total).toBe(1);
    expect((await list(`?category=${BOOTS}`)).total).toBe(0);

    const detail = await call('get', `/v1/buy-requests/${id}`).expect(200);
    expect(detail.body).toMatchObject({
      title: WANTED.title,
      author: 'T*** K***',
      budget: { amountMinor: 150_000, currency: 'TRY' },
      state: 'ACTIVE',
      offers: [],
    });
    expect(JSON.stringify(detail.body)).not.toContain(uuid(buyer));
    await call('get', `/v1/buy-requests/${id}`, undefined, undefined, BG).expect(404);

    await call('post', `/v1/buy-requests/${id}/close`, seller).expect(404);
    await call('post', `/v1/buy-requests/${id}/close`, buyer).expect(204);
    expect((await list()).total).toBe(0);
    const closed = await call('get', `/v1/buy-requests/${id}`).expect(200);
    expect(closed.body.state).toBe('CLOSED');
    const mine = await call('get', '/v1/me/buy-requests', buyer).expect(200);
    expect(mine.body.items).toEqual([expect.objectContaining({ id, state: 'CLOSED' })]);
  });

  it('süresi dolunca sahibi tek istekle yeniden yayınlar', async () => {
    const id = await create();
    await call('post', `/v1/buy-requests/${id}/renew`, buyer).expect(409);
    const past = new Date(Date.now() - 86_400_000);
    await h.databases
      .db('TR')
      .buyRequest.updateMany({ data: { createdAt: past, expiresAt: past } });
    expect((await list()).total).toBe(0);
    await call('post', `/v1/buy-requests/${id}/renew`, seller).expect(404);
    await call('post', `/v1/buy-requests/${id}/renew`, buyer).expect(204);
    expect(await list()).toMatchObject({ total: 1, items: [{ id, state: 'ACTIVE' }] });
  });

  it('girişsiz, telefonsuz, yaptırımlı hesap ve iletişim bilgisi yayınlayamaz', async () => {
    const post = (session: Session | undefined, patch: object = {}) =>
      call('post', '/v1/buy-requests', session, { ...WANTED, ...patch });
    await post(undefined).expect(401);
    await post(await signedUp(h, TR, 'telefonsuz@example.com')).expect(403);
    const refused = await post(buyer, { description: 'Ara: 0532 123 45 67' }).expect(400);
    expect(refused.body.fields).toEqual([{ field: 'description', code: 'contact_info' }]);
    await post(buyer, { categoryId: stableId('category:fashion') }).expect(400);
    await post(buyer, { budgetMinor: 0 }).expect(400);
    await db().user.update({
      where: { id: uuid(buyer) },
      data: { status: 'RESTRICTED', restrictedUntil: new Date(Date.now() + 86_400_000) },
    });
    await post(buyer).expect(403);
  });

  it('aynı anda gelen istekler günlük sınırı birlikte geçemez', async () => {
    const statuses = await Promise.all(
      Array.from(
        { length: 8 },
        async (_, n) =>
          (await call('post', '/v1/buy-requests', buyer, { ...WANTED, title: `Aranan ${n}` }))
            .status,
      ),
    );
    expect(statuses.filter((status) => status === 201)).toHaveLength(5);
    expect(statuses.filter((status) => status === 429)).toHaveLength(3);
  });

  it('öneri: aynı kategori, sınır, tek bildirim, geri alma', async () => {
    const id = await create();
    const offer = (listingId: string, session = seller) =>
      call('put', `/v1/buy-requests/${id}/offers/${listingId}`, session);
    const ids = await Promise.all(
      [1, 2, 3, 4].map((n) => listing(uuid(seller), `Spor ayakkabı ${n}`)),
    );
    await offer(await listing(uuid(seller), 'Deri bot', BOOTS)).expect(400);
    await offer(await listing(uuid(buyer), 'Kendi ayakkabım'), buyer).expect(400);
    await offer(ids[0]!, buyer).expect(400);
    for (const listingId of ids.slice(0, 3)) await offer(listingId).expect(204);
    await offer(ids[0]!).expect(204);
    await offer(ids[3]!).expect(409);
    expect(await notified(buyer, 'buyRequestOffer')).toBe(1);

    const view = await call('get', `/v1/me/buy-requests/${id}`, seller).expect(200);
    expect(view.body.mine).toBe(false);
    expect(view.body.listings.filter((l: { offered: boolean }) => l.offered)).toHaveLength(3);
    // Yayından kalkan ilanın önerisi sayılmaz.
    await db().listing.update({ where: { id: ids[1]! }, data: { status: 'SOLD' } });
    const detail = await call('get', `/v1/buy-requests/${id}`).expect(200);
    expect(detail.body.offerCount).toBe(2);
    expect(detail.body.offers.map((l: { id: string }) => l.id)).toEqual([ids[2], ids[0]]);

    await call('delete', `/v1/buy-requests/${id}/offers/${ids[0]}`, seller).expect(204);
    expect((await list()).items[0]!.offerCount).toBe(1);

    await h.deliverNotifications();
    const mail = h.mail.sent.filter((m) => m.to === 'alici@example.com').at(-1)!;
    expect(mail.text).toContain(WANTED.title);
    expect(mail.text).toContain(`/tr/alim-ilanlari/${id}`);

    await call('post', `/v1/buy-requests/${id}/close`, buyer).expect(204);
    await offer(ids[3]!).expect(409);
  });

  it('şikâyet ve moderatör kararı; gizlenen herkese kapanır, sahibi gerekçeyi görür', async () => {
    const mod = await staffSession(h, 'moderator@example.com', ['MODERATOR'], ['TR']);
    const id = await create();
    const report = (session: Session) =>
      call('post', `/v1/buy-requests/${id}/report`, session, { reason: 'OFFENSIVE' });
    await report(buyer).expect(400);
    await report(seller).expect(204);
    await report(seller).expect(409);
    await call('get', '/v1/admin/tr/buy-requests', seller).expect(403);
    const queue = await call('get', '/v1/admin/tr/buy-requests', mod).expect(200);
    expect(queue.body.items).toEqual([
      expect.objectContaining({ id, reports: [expect.objectContaining({ reason: 'OFFENSIVE' })] }),
    ]);
    const decide = (body: object) =>
      call('post', `/v1/admin/tr/buy-requests/${id}/decide`, mod, body);
    await decide({ decision: 'HIDE' }).expect(400);
    await decide({ decision: 'HIDE', note: 'Yasaklı ürün aranıyor.' }).expect(200);
    await decide({ decision: 'HIDE', note: 'Yasaklı ürün aranıyor.' }).expect(409);
    await call('get', `/v1/buy-requests/${id}`).expect(404);
    expect((await list()).total).toBe(0);
    const mine = await call('get', '/v1/me/buy-requests', buyer).expect(200);
    expect(mine.body.items[0]).toMatchObject({ state: 'HIDDEN', note: 'Yasaklı ürün aranıyor.' });
    expect(await notified(buyer, 'buyRequestHidden')).toBe(1);
    expect(await db().auditLog.count({ where: { action: 'buyRequest.moderated' } })).toBe(1);
  });

  it('hesap silinince alım ilanları da gider', async () => {
    await create();
    await db().user.update({
      where: { id: uuid(buyer) },
      data: { status: 'PENDING_DELETION' },
    });
    expect((await list()).total).toBe(0);
    await h.app.get(PrivacyJobs).anonymize('TR', uuid(buyer));
    expect(await db().buyRequest.count()).toBe(0);
  });
});
