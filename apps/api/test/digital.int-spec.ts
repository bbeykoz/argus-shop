import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { DigitalCrypto } from '../src/digital/digital-crypto.service.js';
import { account, ledger } from '../src/ledger/ledger.js';
import { OrderTimersService } from '../src/orders/order-timers.service.js';
import { signedUp, staffSession, withPhone, type Session } from './int/flows.js';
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

describe('elle teslimli dijital sipariş (Faz 6c)', () => {
  it('stok, teslim bilgisi, ödeme, kanıtlı teslim, iki tarafa teslim bilgisi, onay', async () => {
    const owner = await seller();
    const listingId = await epinListing(owner, 'manual');
    const db = h.databases.db('TR');
    const alice = await buyer('alici@example.com');

    await http()
      .put(`/v1/me/listings/${listingId}/stock`)
      .set(bearer(alice))
      .send({ stock: 2 })
      .expect(404);
    await http()
      .put(`/v1/me/listings/${listingId}/stock`)
      .set(bearer(owner))
      .send({ stock: 2 })
      .expect(200, { stock: 2 });

    const body = { listingId, fulfillment: 'DIGITAL', quantity: 2 };
    await http()
      .post('/v1/orders')
      .set(bearer(alice))
      .set('Idempotency-Key', 'manual-key-0')
      .send(body)
      .expect(400)
      .expect((r) => expect(r.body.fields).toEqual([{ field: 'buyerNote', code: 'required' }]));
    const created = await http()
      .post('/v1/orders')
      .set(bearer(alice))
      .set('Idempotency-Key', 'manual-key-1')
      .send({ ...body, buyerNote: 'Karakter: ArgusKnight' })
      .expect(201);
    expect((await db.listing.findUniqueOrThrow({ where: { id: listingId } })).stock).toBe(0);
    await payOrder(created);
    const publicId = created.body.order.id as string;

    const seen = await http().get(`/v1/orders/${publicId}/delivery`).set(bearer(owner)).expect(200);
    expect(seen.body).toMatchObject({ role: 'seller', buyerNote: 'Karakter: ArgusKnight' });
    expect(seen.headers['cache-control']).toBe('no-store');

    await http()
      .post(`/v1/orders/${publicId}/delivery/proofs`)
      .set(bearer(alice))
      .send({ contentType: 'image/png', size: 1000 })
      .expect(404);
    const ticket = await http()
      .post(`/v1/orders/${publicId}/delivery/proofs`)
      .set(bearer(owner))
      .send({ contentType: 'image/png', size: 4 })
      .expect(200);
    h.storage.upload(ticket.body.key as string, new Uint8Array([1, 2, 3, 4]), 'image/png');

    const delivered = await http()
      .post(`/v1/orders/${publicId}/delivery`)
      .set(bearer(owner))
      .send({ note: 'İşlem no 48213', proofKeys: [ticket.body.key] })
      .expect(200);
    expect(delivered.body.status).toBe('DELIVERED');
    // Son adetler teslim edildi, bekleyen sipariş yok: ilan satıldı.
    expect((await db.listing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe('SOLD');

    const details = await http()
      .get(`/v1/orders/${publicId}/delivery`)
      .set(bearer(alice))
      .expect(200);
    expect(details.body).toMatchObject({
      role: 'buyer',
      note: 'İşlem no 48213',
      proofs: [{ url: expect.stringContaining(ticket.body.key as string) }],
    });
    // Düz metin veritabanında yok.
    const row = await db.order.findUniqueOrThrow({ where: { id: uuid(publicId) } });
    expect(JSON.stringify([row.buyerNoteEnc, row.deliveryNoteEnc])).not.toMatch(/Argus|48213/);

    await http()
      .post(`/v1/orders/${publicId}/approve`)
      .set(bearer(alice))
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('COMPLETED'));
    expect(await ledger.trialBalance(db)).toBe(0n);
  });
});

describe('hesap satışı (Faz 6d, 6e)', () => {
  it('aracılı devir: destek doğrular, kontrol listesi, 14 gün bekleme ve bırakma', async () => {
    const owner = await seller();
    const db = h.databases.db('TR');
    const listingId = (
      await db.listing.create({
        data: {
          id: randomUUID(),
          sellerId: uuid(owner.user.id),
          categoryId: stableId('category:digital.gameAccount'),
          status: 'ACTIVE',
          title: 'Valorant Immortal hesap',
          description: 'Immortal 2, ilk e-posta dahil devredilir.',
          originalLocale: 'tr',
          attributes: { deliveryType: 'account', mediation: 'mediated', game: 'valorant' },
          priceMinor: 100_000n,
          currency: 'TRY',
          delivery: ['DIGITAL'],
          safePayment: true,
          publishedAt: new Date(),
          expiresAt: new Date(Date.now() + 30 * 86_400_000),
        },
      })
    ).id;
    const alice = await buyer('alici@example.com');
    const created = await buy(alice, 'account-key-1', listingId, 1).expect(201);
    expect(created.body.order.amounts.sellerCommission.amountMinor).toBe(10_000);
    const publicId = created.body.order.id as string;
    await payOrder(created);

    // Aracılı devir (6e): bilgiler destek görevlisinin doğrulamasına gider.
    await http()
      .post(`/v1/orders/${publicId}/account`)
      .set(bearer(owner))
      .send({ login: 'argus_knight', password: 'S3cret!pass' })
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('PAID'));
    const row = await db.order.findUniqueOrThrow({ where: { id: uuid(publicId) } });
    expect(row.accountEnc).not.toContain('S3cret');
    await http().get(`/v1/orders/${publicId}/account`).set(bearer(alice)).expect(409);

    const moderator = {
      Authorization: `Bearer ${await staffSession(h, 'moderator@example.com', ['MODERATOR'], ['TR'])}`,
    };
    await http().get('/v1/admin/tr/mediation').set(moderator).expect(403);
    const support = {
      Authorization: `Bearer ${await staffSession(h, 'destek@example.com', ['SUPPORT'], ['TR'])}`,
    };
    await http().get('/v1/admin/bg/mediation').set(support).expect(403);
    const queue = await http().get('/v1/admin/tr/mediation').set(support).expect(200);
    expect(queue.body.items.map((o: { id: string }) => o.id)).toEqual([publicId]);
    await http().get(`/v1/admin/tr/mediation/${publicId}/account`).set(support).expect(403);
    await http().post(`/v1/admin/tr/mediation/${publicId}/claim`).set(support).expect(200);
    await http().post(`/v1/admin/tr/mediation/${publicId}/claim`).set(support).expect(409);
    const credentials = await http()
      .get(`/v1/admin/tr/mediation/${publicId}/account`)
      .set(support)
      .expect(200);
    expect(credentials.headers['cache-control']).toBe('no-store');
    expect(credentials.body.account).toEqual({ login: 'argus_knight', password: 'S3cret!pass' });

    // Üçlü sohbet: alıcının iletisi görevliye, görevlinin iletisi satıcıya.
    await http()
      .post(`/v1/orders/${publicId}/chat`)
      .set(bearer(alice))
      .send({ text: 'Hesabın e-postası da devrediliyor mu?' })
      .expect(201);
    await http()
      .post(`/v1/admin/tr/mediation/${publicId}/messages`)
      .set(support)
      .send({ text: 'Evet, ilk e-posta dahil.' })
      .expect(201);
    const sellerChat = await http()
      .get(`/v1/orders/${publicId}/chat`)
      .set(bearer(owner))
      .expect(200);
    expect(sellerChat.body.items.slice(0, 2)).toMatchObject([
      { side: 'SUPPORT', body: 'Evet, ilk e-posta dahil.', mine: false },
      { side: 'BUYER', mine: false },
    ]);
    await http()
      .post(`/v1/admin/tr/mediation/${publicId}/verify`)
      .set(support)
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('DELIVERED'));
    expect(
      (await db.auditLog.findMany({ where: { targetId: uuid(publicId) } })).map((a) => a.action),
    ).toEqual(
      expect.arrayContaining([
        'support.order_claimed',
        'support.account_viewed',
        'support.mediation_verified',
      ]),
    );

    await http().post(`/v1/orders/${publicId}/approve`).set(bearer(alice)).expect(409);
    const shown = await http().get(`/v1/orders/${publicId}/account`).set(bearer(alice)).expect(200);
    expect(shown.headers['cache-control']).toBe('no-store');
    expect(shown.body.account).toEqual({ login: 'argus_knight', password: 'S3cret!pass' });
    await http().get(`/v1/orders/${publicId}/account`).set(bearer(owner)).expect(404);
    await http().post(`/v1/orders/${publicId}/account/checklist`).set(bearer(alice)).expect(200);
    await http()
      .post(`/v1/orders/${publicId}/approve`)
      .set(bearer(alice))
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('COMPLETED'));

    // Kazanç emanette: cüzdanda blokede, çekilebilir bakiye yok.
    const wallet = await http().get('/v1/me/wallet').set(bearer(owner)).expect(200);
    expect(wallet.body.blocked.amountMinor).toBe(90_000);
    expect(wallet.body.available.amountMinor).toBe(0);
    const completed = await db.order.findUniqueOrThrow({ where: { id: uuid(publicId) } });
    const releaseAt = completed.payoutReleaseAt!;
    const timers = h.app.get(OrderTimersService);
    expect((await timers.sweep('TR', new Date(releaseAt.getTime() - 1))).payoutsReleased).toBe(0);
    expect((await timers.sweep('TR', releaseAt)).payoutsReleased).toBe(1);
    expect(await ledger.balance(db, account.sellerAvailable(uuid(owner.user.id)))).toBe(90_000n);
    expect(
      await db.paymentCommand.count({ where: { orderId: uuid(publicId), type: 'APPROVE' } }),
    ).toBe(1);
    expect(await ledger.trialBalance(db)).toBe(0n);
  });
});

describe('komisyon yönetimi (Faz 6f)', () => {
  it('ADMIN aracılı oranı değiştirir: yeni sipariş panel oranıyla, eski sipariş dondurulmuş', async () => {
    const owner = await seller();
    const db = h.databases.db('TR');
    const listing = (title: string) =>
      db.listing.create({
        data: {
          id: randomUUID(),
          sellerId: uuid(owner.user.id),
          categoryId: stableId('category:digital.gameAccount'),
          status: 'ACTIVE',
          title,
          description: 'Ilk e-posta dahil devredilir, aracılı devir.',
          originalLocale: 'tr',
          attributes: { deliveryType: 'account', mediation: 'mediated', game: 'valorant' },
          priceMinor: 100_000n,
          currency: 'TRY',
          delivery: ['DIGITAL'],
          safePayment: true,
          publishedAt: new Date(),
          expiresAt: new Date(Date.now() + 30 * 86_400_000),
        },
      });
    const alice = await buyer('komisyon@example.com');
    const before = await buy(alice, 'fee-key-1', (await listing('Hesap bir')).id, 1).expect(201);
    expect(before.body.order.amounts.sellerCommission.amountMinor).toBe(10_000);

    const support = {
      Authorization: `Bearer ${await staffSession(h, 'destek-ucret@example.com', ['SUPPORT'], ['TR'])}`,
    };
    const rule = { sellerCommissionBps: 1_200 };
    const body = { categoryKey: 'digital.gameAccount', mediated: true, rule };
    await http().put('/v1/admin/tr/fees').set(support).send(body).expect(403);
    const admin = {
      Authorization: `Bearer ${await staffSession(h, 'yonetici@example.com', ['ADMIN'], ['TR'])}`,
    };
    await http()
      .put('/v1/admin/tr/fees')
      .set(admin)
      .send({ ...body, categoryKey: 'yok.boyle' })
      .expect(422);
    const saved = await http().put('/v1/admin/tr/fees').set(admin).send(body).expect(200);
    expect(saved.body.effective.mediatedCategoryFees['digital.gameAccount']).toEqual(rule);
    expect(saved.body.history[0]).toMatchObject({
      action: 'fees.override_saved',
      metadata: { categoryKey: 'digital.gameAccount', mediated: true, before: null, after: rule },
    });

    const table = await http().get('/v1/fees').set('Host', TR).expect(200);
    expect(table.body.mediatedCategoryFees['digital.gameAccount']).toEqual(rule);
    expect(table.body.categoryFees['digital.gameAccount']).toEqual({ sellerCommissionBps: 600 });

    const after = await buy(alice, 'fee-key-2', (await listing('Hesap iki')).id, 1).expect(201);
    expect(after.body.order.amounts.sellerCommission.amountMinor).toBe(12_000);
    const frozen = await db.order.findUniqueOrThrow({
      where: { id: uuid(before.body.order.id as string) },
    });
    expect(frozen.sellerCommissionMinor).toBe(10_000n);

    await http()
      .delete('/v1/admin/tr/fees?categoryKey=digital.gameAccount&mediated=true')
      .set(admin)
      .expect(200);
    await http()
      .delete('/v1/admin/tr/fees?categoryKey=digital.gameAccount&mediated=true')
      .set(admin)
      .expect(404);
  });
});
