import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { NotificationDeliveryService } from '../src/notifications/notification-delivery.service.js';
import { signedUp, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 4e: bildirim merkezi gerçek PostgreSQL üzerinde (ADR-0028): pazarlar arası sohbette
 * alıcının kendi marketinde bildirim, outbox kayıtları, okunmamış mesaj e-postası, zil listesi
 * ve kanal tercihleri.
 */
const TR = 'tr.localhost';
const BG = 'bg.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const uuid = (session: Session) => session.user.id.replace(/^[a-z]{2}_/, '');
const marketOf = (session: Session) => session.user.id.slice(0, 2).toUpperCase() as 'TR' | 'BG';

beforeAll(async () => {
  h = await createHarness();
  for (const market of ['TR', 'BG'] as const) await h.app.get(CatalogSeeder).seed(market);
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

/** Kayıtlı, e-postası ve telefonu doğrulanmış (KYC 1) kullanıcı. */
async function member(host: string, email: string, name: string): Promise<Session> {
  const session = await signedUp(h, host, email);
  const db = h.databases.db(marketOf(session));
  await db.user.update({
    where: { id: uuid(session) },
    data: { kycLevel: 1, emailVerifiedAt: new Date() },
  });
  await db.profile.update({ where: { userId: uuid(session) }, data: { displayName: name } });
  return session;
}

async function listing(seller: Session) {
  const row = await h.databases.db('TR').listing.create({
    data: {
      id: randomUUID(),
      sellerId: uuid(seller),
      categoryId: SHOES,
      status: 'ACTIVE',
      title: 'Siyah deri bot',
      description: 'Bir kez giyildi, kutusuyla birlikte gönderilir.',
      originalLocale: 'tr',
      priceMinor: 250_000n,
      currency: 'TRY',
      publishedAt: new Date(),
    },
  });
  return row.id;
}

const call = (
  method: 'get' | 'post' | 'put',
  session: Session,
  path: string,
  body?: object,
  host = TR,
) => {
  const req = http()[method](path).set('Host', host).set(bearer(session));
  return body ? req.send(body) : req;
};

describe('bildirim merkezi', () => {
  it('BG alıcının mesajı: TR satıcıya 15 dk gecikmeli tek e-posta; okununca atlanır', async () => {
    const seller = await member(TR, 'satici@example.com', 'Mehmet');
    const buyer = await member(BG, 'kupuvach@example.com', 'Иван');
    const listingId = await listing(seller);
    const started = await call('post', buyer, '/v1/conversations', {
      listingId,
      text: 'Здравейте, изпращате ли до България?',
    }).expect(201);
    const id = started.body.id as string;
    await call('post', buyer, `/v1/conversations/${id}/messages`, { text: 'IBAN?' }, BG).expect(
      201,
    );

    const db = h.databases.db('TR');
    const deliveries = await db.notificationDelivery.findMany({ where: { userId: uuid(seller) } });
    expect(deliveries).toHaveLength(1);
    const [email] = deliveries;
    expect(email).toMatchObject({ channel: 'EMAIL', status: 'PENDING', groupKey: `c:${id}` });
    expect(email!.dueAt.getTime() - email!.createdAt.getTime()).toBe(15 * 60_000);
    // Yeni mesaj zil listesine girmez (gelen kutusu rozeti yeterli).
    const bell = await call('get', seller, '/v1/notifications').expect(200);
    expect(bell.body).toMatchObject({ items: [], unread: 0 });

    const deliver = h.app.get(NotificationDeliveryService);
    expect(await deliver.deliver('TR', email!.id)).toBe('sent');
    const sent = h.mail.sent.filter((m) => m.to === 'satici@example.com').at(-1)!;
    expect(sent.subject).toBe('Yeni mesajınız var');
    expect(sent.text).toContain('Иван, "Siyah deri bot" ilanı hakkında size mesaj gönderdi.');
    expect(sent.text).not.toContain('IBAN');
    expect(sent.text).toContain(`http://tr.localhost:3000/tr/mesajlar/${id}`);

    // Satıcı okur, alıcı yeniden yazar: yeni e-posta kaydı; satıcı okursa gönderilmez.
    await call('post', seller, `/v1/conversations/${id}/read`).expect(204);
    await call('post', buyer, `/v1/conversations/${id}/messages`, { text: 'Ало?' }, BG).expect(201);
    const second = await db.notificationDelivery.findFirstOrThrow({
      where: { userId: uuid(seller), status: 'PENDING' },
    });
    await call('post', seller, `/v1/conversations/${id}/read`).expect(204);
    expect(await deliver.deliver('TR', second.id)).toBe('skipped');
  });

  it('teklif zile düşer, gerçek zamanlı değil REST ile okunur; tercih ve okundu', async () => {
    const seller = await member(TR, 'satici@example.com', 'Mehmet');
    const buyer = await member(TR, 'alici@example.com', 'Ayşe');
    const listingId = await listing(seller);
    const started = await call('post', buyer, '/v1/conversations', {
      listingId,
      text: 'Merhaba',
    }).expect(201);
    const id = started.body.id as string;
    await call('post', buyer, `/v1/conversations/${id}/offers`, { amountMinor: 200_000 }).expect(
      201,
    );

    const bell = await call('get', seller, '/v1/notifications').expect(200);
    expect(bell.body.unread).toBe(1);
    expect(bell.body.items[0]).toMatchObject({
      type: 'offerReceived',
      category: 'offers',
      values: { from: 'Ayşe', listingTitle: 'Siyah deri bot' },
      amount: { amountMinor: 200_000, currency: 'TRY' },
      target: { page: 'conversation', params: { id } },
      readAt: null,
    });
    await call('get', seller, '/v1/notifications/unread').expect(200).expect({ notifications: 1 });
    await call('post', seller, `/v1/notifications/${bell.body.items[0].id}/read`).expect(204);
    await call('get', seller, '/v1/notifications/unread').expect({ notifications: 0 });
    // Başkasının bildirimi okunamaz.
    await call('post', buyer, `/v1/notifications/${bell.body.items[0].id}/read`).expect(404);

    // E-postayı kapat, SMS'i aç: telefon doğrulanmamış, SMS kaydı oluşmaz.
    await call('put', seller, '/v1/notifications/preferences', {
      category: 'offers',
      channel: 'email',
      enabled: false,
    }).expect(204);
    await call('put', seller, '/v1/notifications/preferences', {
      category: 'security',
      channel: 'email',
      enabled: false,
    }).expect(400);
    const prefs = await call('get', seller, '/v1/notifications/preferences').expect(200);
    expect(
      prefs.body.categories.find((c: { category: string }) => c.category === 'offers'),
    ).toEqual({
      category: 'offers',
      channels: [
        { channel: 'inApp', enabled: true, locked: false },
        { channel: 'email', enabled: false, locked: false },
        { channel: 'sms', enabled: false, locked: false },
        { channel: 'push', enabled: true, locked: false },
      ],
    });
    const before = await h.databases
      .db('TR')
      .notificationDelivery.count({ where: { userId: uuid(seller), channel: 'EMAIL' } });
    const counter = await call('post', seller, `/v1/conversations/${id}/offers`, {
      amountMinor: 230_000,
    }).expect(201);
    await call('post', buyer, `/v1/offers/${counter.body.id}/accept`).expect(200);
    const after = await h.databases
      .db('TR')
      .notificationDelivery.count({ where: { userId: uuid(seller), channel: 'EMAIL' } });
    expect(after).toBe(before);
    await call('post', seller, '/v1/notifications/read-all').expect(204);
    await call('get', seller, '/v1/notifications/unread').expect({ notifications: 0 });
  });

  it('push cihazı kaydı ve silme', async () => {
    const user = await member(BG, 'ivan@example.com', 'Иван');
    const device = await call(
      'post',
      user,
      '/v1/devices',
      { platform: 'ANDROID', token: 'fcm-token-0123456789abcdef' },
      BG,
    ).expect(201);
    expect(device.body.id).toMatch(/^bg_/);
    await http()
      .delete(`/v1/devices/${device.body.id}`)
      .set('Host', BG)
      .set(bearer(user))
      .expect(204);
    await http()
      .delete(`/v1/devices/${device.body.id}`)
      .set('Host', BG)
      .set(bearer(user))
      .expect(404);
  });
});
