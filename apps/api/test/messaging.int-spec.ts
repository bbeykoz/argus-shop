import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { PrivacyJobs } from '../src/privacy/privacy-jobs.service.js';
import { signedUp, staffSession, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 4a: sohbet, teklif, engelleme ve şikâyet gerçek PostgreSQL üzerinde (ADR-0024):
 * pazarlar arası sohbet, okunmamış sayısı sorgusu, bekleyen teklifin kısmi benzersiz dizini.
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

/** Kayıtlı ve telefonu doğrulanmış (KYC 1) kullanıcı. */
async function member(host: string, email: string): Promise<Session> {
  const session = await signedUp(h, host, email);
  await h.databases
    .db(marketOf(session))
    .user.update({ where: { id: uuid(session) }, data: { kycLevel: 1 } });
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
  method: 'get' | 'post' | 'delete',
  session: Session,
  path: string,
  body?: object,
  host = TR,
) => {
  const req = http()[method](path).set('Host', host).set(bearer(session));
  return body ? req.send(body) : req;
};

describe('sohbet', () => {
  it('TR alıcı ve BG alıcı aynı ilana yazar; gelen kutuları, okunmamış sayısı, okundu', async () => {
    const seller = await member(TR, 'satici@example.com');
    const buyer = await member(TR, 'alici@example.com');
    const bgBuyer = await member(BG, 'kupuvach@example.com');
    const listingId = await listing(seller);

    const started = await call('post', buyer, '/v1/conversations', {
      listingId,
      text: 'Merhaba, 42 numara mı?',
    }).expect(201);
    const conversationId = started.body.id as string;
    expect(conversationId).toMatch(/^tr_/);
    // BG kullanıcısı TR ilanına TR alan adından yazar; sohbet TR veritabanında.
    const cross = await call('post', bgBuyer, '/v1/conversations', {
      listingId,
      text: 'Здравейте, изпращате ли до България?',
    }).expect(201);
    expect(cross.body.id).toMatch(/^tr_/);

    expect((await call('get', seller, '/v1/conversations/unread').expect(200)).body).toEqual({
      conversations: 2,
    });
    const inbox = await call('get', seller, '/v1/conversations').expect(200);
    expect(inbox.body.items).toHaveLength(2);
    expect(inbox.body.items[0]).toMatchObject({
      side: 'SELLER',
      unread: 1,
      lastKind: 'TEXT',
      listing: { id: listingId, title: 'Siyah deri bot', market: 'TR' },
      counterpart: { id: bgBuyer.user.id, market: 'BG', available: true },
    });

    // BG kullanıcısının gelen kutusu (BG alan adından) TR'deki sohbeti gösterir.
    const bgInbox = await call('get', bgBuyer, '/v1/conversations', undefined, BG).expect(200);
    expect(bgInbox.body.items.map((i: { id: string }) => i.id)).toEqual([cross.body.id]);
    const detail = await call('get', bgBuyer, `/v1/conversations/${cross.body.id}`, undefined, BG);
    expect(detail.body).toMatchObject({ side: 'BUYER', offersEnabled: false, readByThemAt: null });

    await call('post', seller, `/v1/conversations/${conversationId}/messages`, {
      text: 'Evet, 42.',
    }).expect(201);
    await call('post', seller, `/v1/conversations/${conversationId}/read`).expect(204);
    expect((await call('get', seller, '/v1/conversations/unread')).body.conversations).toBe(1);
    expect((await call('get', buyer, '/v1/conversations/unread')).body.conversations).toBe(1);
    const messages = await call('get', buyer, `/v1/conversations/${conversationId}/messages`);
    expect(
      messages.body.items.map((m: { body: string; fromMe: boolean }) => [m.body, m.fromMe]),
    ).toEqual([
      ['Evet, 42.', false],
      ['Merhaba, 42 numara mı?', true],
    ]);

    // Üçüncü kişi sohbeti göremez.
    const stranger = await member(TR, 'yabanci@example.com');
    await call('get', stranger, `/v1/conversations/${conversationId}/messages`).expect(404);
  });

  it('telefon doğrulanmamış kullanıcı ileti gönderemez', async () => {
    const seller = await member(TR, 'satici@example.com');
    const fresh = await signedUp(h, TR, 'yeni@example.com');
    const listingId = await listing(seller);
    const res = await call('post', fresh, '/v1/conversations', { listingId, text: 'Selam' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('messaging.errors.phoneRequired');
  });
});

describe('teklif', () => {
  it('teklif, karşı teklif, kabul ve ödeme sayfası; eş zamanlı iki teklif', async () => {
    const seller = await member(TR, 'satici@example.com');
    const buyer = await member(TR, 'alici@example.com');
    const listingId = await listing(seller);
    const { id } = (
      await call('post', buyer, '/v1/conversations', { listingId, text: 'Merhaba' }).expect(201)
    ).body;

    // Aynı anda iki teklif: biri geçer, diğeri kısmi benzersiz dizinle 409.
    const both = await Promise.all([
      call('post', buyer, `/v1/conversations/${id}/offers`, { amountMinor: 200_000 }),
      call('post', buyer, `/v1/conversations/${id}/offers`, { amountMinor: 210_000 }),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
    const counter = await call('post', seller, `/v1/conversations/${id}/offers`, {
      amountMinor: 230_000,
    }).expect(201);
    expect(counter.body).toMatchObject({ status: 'PENDING', fromMe: true });

    const accepted = await call('post', buyer, `/v1/offers/${counter.body.id}/accept`).expect(200);
    expect(accepted.body.checkoutOfferId).toBe(counter.body.id);
    const checkout = await call('get', buyer, `/v1/offers/${counter.body.id}/checkout`).expect(200);
    expect(checkout.body).toMatchObject({
      offer: { status: 'ACCEPTED', amount: { amountMinor: 230_000, currency: 'TRY' } },
      listing: { id: listingId },
      safePayEnabled: true,
    });
    await call('get', seller, `/v1/offers/${counter.body.id}/checkout`).expect(404);
  });
});

describe('engelleme ve şikâyet', () => {
  it('engellenen yazamaz; şikâyet bir kez', async () => {
    const seller = await member(TR, 'satici@example.com');
    const buyer = await member(TR, 'alici@example.com');
    const listingId = await listing(seller);
    const { id } = (
      await call('post', buyer, '/v1/conversations', {
        listingId,
        text: 'IBAN at, havale yapayım',
      }).expect(201)
    ).body;
    await call('post', seller, `/v1/conversations/${id}/reports`, {
      reason: 'OFF_PLATFORM_PAYMENT',
    }).expect(204);
    await call('post', seller, `/v1/conversations/${id}/reports`, { reason: 'SPAM' }).expect(409);

    await call('post', seller, '/v1/blocks', { userId: buyer.user.id }).expect(204);
    const blocked = await call('post', buyer, `/v1/conversations/${id}/messages`, {
      text: 'Selam?',
    });
    expect(blocked.status).toBe(403);
    expect((await call('get', seller, '/v1/blocks')).body).toHaveLength(1);
    await call('delete', seller, `/v1/blocks/${buyer.user.id}`).expect(204);
    await call('post', buyer, `/v1/conversations/${id}/messages`, { text: 'Selam?' }).expect(201);
  });
});

describe('dolandırıcılık önleme (ADR-0025)', () => {
  it('IBAN ve WhatsApp uyarısı; tekrar eden ihlal hesabı süreli kısıtlar', async () => {
    const seller = await member(TR, 'satici@example.com');
    const bgBuyer = await member(BG, 'kupuvach@example.com');
    const listingId = await listing(seller);
    const { id } = (
      await call('post', bgBuyer, '/v1/conversations', {
        listingId,
        text: 'Пишете ми на https://wa.me/359888123456',
      }).expect(201)
    ).body;
    const sent = await call('post', seller, `/v1/conversations/${id}/messages`, {
      text: 'Kaparo için IBAN: TR33 0006 1005 1978 6457 8413 26',
    }).expect(201);
    expect(sent.body.warnings).toEqual(['iban']);
    const page = await call('get', bgBuyer, `/v1/conversations/${id}/messages`, undefined, BG);
    expect(page.body.items.map((m: { warnings: string[] }) => m.warnings)).toEqual([
      ['iban'],
      ['messenger'],
    ]);
    // İhlal gönderenin kendi marketinde: satıcı TR, alıcı BG.
    expect(await h.databases.db('TR').messagingStrike.count()).toBe(1);
    expect(await h.databases.db('BG').messagingStrike.count()).toBe(1);

    // Eşiğin bir altına kadar başka sohbetlerde ihlal; bir sonraki ihlal kısıtlar.
    await h.databases.db('TR').messagingStrike.createMany({
      data: Array.from({ length: 3 }, () => ({
        userId: uuid(seller),
        conversationMarket: 'TR' as const,
        conversationId: randomUUID(),
        messageId: randomUUID(),
        kinds: ['iban'],
      })),
    });
    const other = await member(TR, 'baska@example.com');
    const second = (
      await call('post', other, '/v1/conversations', { listingId, text: 'Merhaba' }).expect(201)
    ).body.id as string;
    await call('post', seller, `/v1/conversations/${second}/messages`, {
      text: 'Ödemeyi şuradan yap: guvenli-odeme-argus.com/abc',
    }).expect(201);
    const user = await h.databases.db('TR').user.findUniqueOrThrow({ where: { id: uuid(seller) } });
    expect(user.status).toBe('RESTRICTED');
    // Kısıtlama yaptırım kaydıdır (ADR-0048): mevcut sohbet sürer, yeni yayın yapılamaz.
    expect(
      await h.databases.db('TR').penalty.findFirst({ where: { userId: uuid(seller) } }),
    ).toMatchObject({ level: 'RESTRICTION', reason: 'OFF_PLATFORM', source: 'AUTOMATED' });
    await call('post', seller, `/v1/conversations/${id}/messages`, { text: 'Selam' }).expect(201);
    const denied = await call('post', seller, `/v1/me/listings/${listingId}/publish`).expect(403);
    expect(denied.body.code).toBe('penalties.errors.restricted');
  });
});

describe('mesaj şikâyeti moderasyonu (ADR-0029)', () => {
  it('moderatör kuyruğu görür, sohbeti inceler, kısıtlar; yetkisiz ve başka market erişemez', async () => {
    const seller = await member(TR, 'satici@example.com');
    const buyer = await member(TR, 'alici@example.com');
    const listingId = await listing(seller);
    const { id } = (
      await call('post', buyer, '/v1/conversations', {
        listingId,
        text: 'IBAN at, havale yapayım',
      }).expect(201)
    ).body;
    await call('post', seller, `/v1/conversations/${id}/reports`, {
      reason: 'OFF_PLATFORM_PAYMENT',
      note: 'Havale istiyor',
    }).expect(204);

    const mod = {
      Authorization: `Bearer ${await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR'])}`,
    };
    await http().get('/v1/admin/tr/message-reports').set(bearer(buyer)).expect(403);
    await http().get('/v1/admin/bg/message-reports').set(mod).expect(403);
    const queue = await http().get('/v1/admin/tr/message-reports').set(mod).expect(200);
    expect(queue.body.items).toEqual([
      expect.objectContaining({
        reason: 'OFF_PLATFORM_PAYMENT',
        reporterSide: 'SELLER',
        listingTitle: 'Siyah deri bot',
        crossMarket: false,
      }),
    ]);
    const reportId = queue.body.items[0].id;
    const detail = await http()
      .get(`/v1/admin/tr/message-reports/${reportId}`)
      .set(mod)
      .expect(200);
    expect(detail.body.messages).toEqual([
      expect.objectContaining({ body: 'IBAN at, havale yapayım', fromMe: false }),
    ]);
    const db = h.databases.db('TR');
    expect(await db.auditLog.count({ where: { action: 'messaging.report_viewed' } })).toBe(1);

    await http()
      .post(`/v1/admin/tr/message-reports/${reportId}/resolve`)
      .set(mod)
      .send({ decision: 'BAN' })
      .expect(400);
    const resolved = await http()
      .post(`/v1/admin/tr/message-reports/${reportId}/resolve`)
      .set(mod)
      .send({ decision: 'RESTRICT' })
      .expect(200);
    expect(resolved.body).toMatchObject({
      status: 'ACTIONED',
      restrictedUntil: expect.any(String),
    });
    expect(await db.user.findUnique({ where: { id: uuid(buyer) } })).toMatchObject({
      status: 'RESTRICTED',
    });
    await call('post', buyer, `/v1/conversations/${id}/messages`, { text: 'Selam?' }).expect(201);
    const denied = await call('post', buyer, `/v1/me/listings/${randomUUID()}/publish`).expect(403);
    expect(denied.body.code).toBe('penalties.errors.restricted');
    await http()
      .post(`/v1/admin/tr/message-reports/${reportId}/resolve`)
      .set(mod)
      .send({ decision: 'DISMISS' })
      .expect(409);
    expect((await http().get('/v1/admin/tr/message-reports').set(mod)).body.items).toHaveLength(0);
  });
});

describe('hesap silme ve mesajlar (KVKK, ADR-0029)', () => {
  it('silinen alıcının iletileri içeriksiz kalır; satıcının sohbetleri ilanla silinir', async () => {
    const seller = await member(TR, 'satici@example.com');
    const bgBuyer = await member(BG, 'kupuvach@example.com');
    const listingId = await listing(seller);
    const { id } = (
      await call('post', bgBuyer, '/v1/conversations', { listingId, text: 'Здравей' }).expect(201)
    ).body;
    await call('post', seller, `/v1/conversations/${id}/messages`, { text: 'Merhaba' }).expect(201);

    const jobs = h.app.get(PrivacyJobs);
    await h.databases.db('BG').user.update({
      where: { id: uuid(bgBuyer) },
      data: { status: 'PENDING_DELETION' },
    });
    expect(await jobs.anonymize('BG', uuid(bgBuyer))).toBe(true);
    const thread = await call('get', seller, `/v1/conversations/${id}/messages`).expect(200);
    expect(
      thread.body.items.map((m: { body: string | null; redacted: boolean }) => [
        m.body,
        m.redacted,
      ]),
    ).toEqual([
      ['Merhaba', false],
      [null, true],
    ]);
    const detail = await call('get', seller, `/v1/conversations/${id}`).expect(200);
    expect(detail.body.counterpart).toMatchObject({ available: false });

    await h.databases.db('TR').user.update({
      where: { id: uuid(seller) },
      data: { status: 'PENDING_DELETION' },
    });
    expect(await jobs.anonymize('TR', uuid(seller))).toBe(true);
    expect(await h.databases.db('TR').conversation.count()).toBe(0);
    expect(await h.databases.db('TR').message.count()).toBe(0);
  });
});
