import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { DigitalCrypto } from '../src/digital/digital-crypto.service.js';
import { ledger } from '../src/ledger/ledger.js';
import { signedUp, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 6a (ADR-0037): dijital kod deposu, gerçek veritabanında kör dizin tekilliği. Faz 6b
 * (ADR-0038): adetli sipariş, eşzamanlı kod ayırma, ödemede anında teslim, kod gösterimi.
 */
const TR = 'tr.localhost';
const EPIN = stableId('category:digital.epin');
let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function epinListing(owner: Session, deliveryType = 'instant') {
  const row = await h.databases.db('TR').listing.create({
    data: {
      id: randomUUID(),
      sellerId: uuid(owner.user.id),
      categoryId: EPIN,
      status: 'ACTIVE',
      title: 'Valorant 1000 VP',
      description: 'Anında teslim e-pin kodu.',
      originalLocale: 'tr',
      attributes: { deliveryType, game: 'valorant', denomination: '1000 VP' },
      priceMinor: 25_000n,
      currency: 'TRY',
      delivery: ['DIGITAL'],
      safePayment: true,
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    },
  });
  return row.id;
}

describe('dijital kod deposu', () => {
  it('CSV yükleme, şifreli saklama, markette tekillik, liste ve silme', async () => {
    const owner = await withPhone(h, TR, 'epin@example.com', '+905321234567');
    const listingId = await epinListing(owner);
    const codes = `/v1/me/listings/${listingId}/codes`;

    const uploaded = await http()
      .post(codes)
      .set(bearer(owner))
      .send({ text: 'kod;tutar\nVLRT-AAAA-1111;1000\nVLRT-BBBB-2222;1000\nVLRT-AAAA-1111;1000\n' })
      .expect(200);
    expect(uploaded.body).toEqual({
      lines: 3,
      added: 2,
      duplicates: 1,
      invalid: 0,
      stock: { available: 2, reserved: 0, sold: 0 },
    });
    const db = h.databases.db('TR');
    const rows = await db.digitalCode.findMany({ orderBy: { createdAt: 'asc' } });
    expect(rows.map((r) => r.codeEnc).join()).not.toContain('VLRT');
    expect(h.app.get(DigitalCrypto).decrypt('TR', `code:${listingId}`, rows[0]!.codeEnc)).toBe(
      'VLRT-AAAA-1111',
    );

    // Aynı kod başka satıcının ilanına da yüklenemez (benzersiz kör dizin).
    const other = await withPhone(h, TR, 'baska@example.com', '+905321234568');
    const otherListing = await epinListing(other);
    await http()
      .post(`/v1/me/listings/${otherListing}/codes`)
      .set(bearer(other))
      .send({ text: 'VLRT-BBBB-2222\nVLRT-CCCC-3333' })
      .expect(200)
      .expect((r) => expect(r.body).toMatchObject({ added: 1, duplicates: 1 }));

    // Başkasının ilanı görünmez; telefonu doğrulanmamış kullanıcı yükleyemez.
    await http().get(codes).set(bearer(other)).expect(404);
    const plain = await signedUp(h, TR, 'yeni@example.com');
    await http().post(codes).set(bearer(plain)).send({ text: 'X-1234' }).expect(403);

    const list = await http().get(codes).set(bearer(owner)).expect(200);
    expect(list.body.items).toHaveLength(2);
    expect(JSON.stringify(list.body)).not.toContain('VLRT');
    await http()
      .delete(`${codes}/${list.body.items[0].id as string}`)
      .set(bearer(owner))
      .expect(200, { available: 1, reserved: 0, sold: 0 });
  });

  it('elle teslimli ilana kod yüklenmez; dil mesajı', async () => {
    const owner = await withPhone(h, TR, 'elle@example.com', '+905321234569');
    const listingId = await epinListing(owner, 'manual');
    const res = await http()
      .post(`/v1/me/listings/${listingId}/codes`)
      .set(bearer(owner))
      .set('Accept-Language', 'tr')
      .send({ text: 'X-1234' })
      .expect(409);
    expect(res.body.code).toBe('digital.errors.notInstant');
    expect(res.body.message).toContain('anında');
  });
});

/** Kuruluş kaydı tamam satıcı (Güvenli Öde ile satabilir). */
async function seller(): Promise<Session> {
  const session = await withPhone(h, TR, 'satici@example.com', '+905321234560');
  const auth = bearer(session);
  await http()
    .post('/v1/me/kyc/identity')
    .set(auth)
    .send({
      nationalId: '10000000146',
      firstName: 'Ayşe',
      lastName: 'Yılmaz',
      birthDate: '1990-01-15',
    })
    .expect(200);
  await http()
    .post('/v1/me/bank-accounts')
    .set(auth)
    .send({ iban: 'TR33 0006 1005 1978 6457 8413 26', holderName: 'Ayşe Yılmaz' })
    .expect(201);
  await http().post('/v1/me/seller-account').set(auth).expect(200);
  return session;
}

async function buyer(email: string): Promise<Session> {
  const session = await signedUp(h, TR, email);
  await h.databases
    .db('TR')
    .user.update({ where: { id: uuid(session.user.id) }, data: { kycLevel: 1 } });
  return session;
}

const buy = (session: Session, key: string, listingId: string, quantity: number) =>
  http()
    .post('/v1/orders')
    .set(bearer(session))
    .set('Idempotency-Key', key)
    .send({ listingId, fulfillment: 'DIGITAL', quantity });

const payOrder = async (created: request.Response) => {
  const sessionRef = (created.body.checkout.redirectUrl as string).split('/').at(-1)!;
  await http()
    .post(`/v1/dev/payments/${sessionRef}/complete`)
    .send({ outcome: 'success' })
    .expect(200, { status: 'SUCCEEDED' });
};

describe('anında teslimli kod siparişi', () => {
  it('eşzamanlı ayırma, ödemede anında teslim, kod gösterimi ve kaydı, stok bitince satıldı', async () => {
    const owner = await seller();
    const listingId = await epinListing(owner);
    await http()
      .post(`/v1/me/listings/${listingId}/codes`)
      .set(bearer(owner))
      .send({ text: 'VLRT-AAAA-1111\nVLRT-BBBB-2222\nVLRT-CCCC-3333' })
      .expect(200);
    const alice = await buyer('alici@example.com');
    const bob = await buyer('diger@example.com');

    const quote = await http()
      .post('/v1/orders/quote')
      .set(bearer(alice))
      .send({ listingId, fulfillment: 'DIGITAL', quantity: 2 })
      .expect(200);
    expect(quote.body).toMatchObject({
      amounts: { item: { amountMinor: 50_000 }, shipping: { amountMinor: 0 } },
      quantity: 2,
      digital: { delivery: 'INSTANT', available: 3, maxQuantity: 3 },
    });

    // 3 kod, iki alıcı ikişer adet: biri alır, diğeri yeniden denedikten sonra stok yok (409).
    const [first, second] = await Promise.all([
      buy(alice, 'alice-digital-1', listingId, 2),
      buy(bob, 'bob-digital-001', listingId, 2),
    ]);
    expect([first.status, second.status].sort()).toEqual([201, 409]);
    const loser = first.status === 201 ? second : first;
    expect(loser.body.code).toBe('digital.errors.outOfStock');
    const winner = first.status === 201 ? first : second;
    const winnerSession = first.status === 201 ? alice : bob;
    const otherSession = winnerSession === alice ? bob : alice;

    // İlan yayında kalır; aynı ilanda ikinci açık sipariş (açık sipariş tekilliği dijitalde yok).
    const db = h.databases.db('TR');
    expect((await db.listing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe(
      'ACTIVE',
    );
    const last = await buy(otherSession, 'other-digital-1', listingId, 1).expect(201);
    await buy(otherSession, 'other-digital-2', listingId, 1).expect(409);

    const publicId = winner.body.order.id as string;
    await http().get(`/v1/orders/${publicId}/codes`).set(bearer(winnerSession)).expect(409);
    const started = Date.now();
    await payOrder(winner);
    const detail = await http()
      .get(`/v1/orders/${publicId}`)
      .set(bearer(winnerSession))
      .expect(200);
    expect(detail.body).toMatchObject({
      status: 'DELIVERED',
      quantity: 2,
      digital: { delivery: 'INSTANT', codesViewedAt: null },
      actions: ['codes', 'approved', 'issueReported'],
    });
    expect(Date.parse(detail.body.deliveredAt as string) - started).toBeLessThan(5_000);
    expect(detail.body.events.map((e: { event: string }) => e.event)).toEqual([
      'paid',
      'digitalDelivered',
    ]);

    const shown = await http()
      .get(`/v1/orders/${publicId}/codes`)
      .set(bearer(winnerSession))
      .set('User-Agent', 'int-test')
      .expect(200);
    expect(shown.headers['cache-control']).toBe('no-store');
    expect(shown.body.codes.map((c: { code: string }) => c.code)).toEqual([
      'VLRT-AAAA-1111',
      'VLRT-BBBB-2222',
    ]);
    await http().get(`/v1/orders/${publicId}/codes`).set(bearer(owner)).expect(404);
    const views = await db.digitalCodeView.findMany({ where: { orderId: uuid(publicId) } });
    expect(views).toHaveLength(1);
    expect(views[0]).toMatchObject({ userId: uuid(winnerSession.user.id), userAgent: 'int-test' });
    const sellerDetail = await http().get(`/v1/orders/${publicId}`).set(bearer(owner)).expect(200);
    expect(sellerDetail.body.digital.codesViewedAt).toBe(shown.body.firstViewedAt);

    // Son kod satılınca ilan satıldı.
    await payOrder(last);
    expect((await db.listing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe('SOLD');

    await http()
      .post(`/v1/orders/${publicId}/approve`)
      .set(bearer(winnerSession))
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('COMPLETED'));
    expect(await ledger.trialBalance(db)).toBe(0n);
  });
});
