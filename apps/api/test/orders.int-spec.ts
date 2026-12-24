import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { account, ledger } from '../src/ledger/ledger.js';
import { OrderTimersService } from '../src/orders/order-timers.service.js';
import { PaymentCommandsService } from '../src/payments/payment-commands.service.js';
import { ReconciliationService } from '../src/payments/reconciliation.service.js';
import { signedUp, staffSession, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 5c (ADR-0032): "Hemen Al" ile sipariş, ilan rezervasyonu ve tekrar koruması, ödeme
 * taklidi, platform gönderi kodu, imzalı kargo bildirimleri, alıcı onayı ve zamanlayıcılar
 * (gerçek DB: açık sipariş tekilliği ve defter tetikleyicileri dahil).
 */
const TR = 'tr.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');
let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
  await h.app.get(CatalogSeeder).seed('BG');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function seller(): Promise<Session> {
  const session = await withPhone(h, TR, 'satici@example.com', '+905321234567');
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

async function buyer(email: string, host = TR): Promise<Session> {
  const session = await signedUp(h, host, email);
  await h.databases
    .db(marketOf(session))
    .user.update({ where: { id: uuid(session.user.id) }, data: { kycLevel: 1 } });
  return session;
}

const marketOf = (session: Session) => session.user.id.slice(0, 2).toUpperCase() as 'TR' | 'BG';

async function listing(owner: Session) {
  const market = marketOf(owner);
  const row = await h.databases.db(market).listing.create({
    data: {
      id: randomUUID(),
      sellerId: uuid(owner.user.id),
      categoryId: SHOES,
      status: 'ACTIVE',
      title: 'Siyah deri bot',
      description: 'Bir kez giyildi, kutusuyla birlikte gönderilir.',
      originalLocale: 'tr',
      priceMinor: 250_000n,
      currency: market === 'TR' ? 'TRY' : 'EUR',
      delivery: ['SHIPPING', 'PICKUP'],
      safePayment: true,
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    },
  });
  return row.id;
}

async function place() {
  const db = h.databases.db('TR');
  const existing = await db.place.findFirst({ where: { level: 2 } });
  if (existing) return existing.id;
  const created = await db.place.create({
    data: { id: randomUUID(), code: '34-test', level: 2, name: 'Kadıköy', nameLatin: 'Kadikoy' },
  });
  return created.id;
}

const order = (session: Session, key: string, body: object, host = TR) =>
  http()
    .post('/v1/orders')
    .set('Host', host)
    .set(bearer(session))
    .set('Idempotency-Key', key)
    .send(body);

describe('kargolu güvenli ödeme', () => {
  it('Hemen Al → öde → kargo kodu → kargo bildirimi → onay; ilan satıldı, defter dengede', async () => {
    const owner = await seller();
    const listingId = await listing(owner);
    const alice = await buyer('alici@example.com');
    const bob = await buyer('diger@example.com');
    const body = {
      listingId,
      fulfillment: 'SHIPPING',
      address: {
        kind: 'ADDRESS',
        fullName: 'Ali Veli',
        phone: '0532 765 43 21',
        placeId: await place(),
        line: 'Bahariye Cad. No: 5 D: 3',
        postalCode: '34710',
      },
    };

    const quote = await http()
      .post('/v1/orders/quote')
      .set(bearer(alice))
      .send({ listingId, fulfillment: 'SHIPPING' })
      .expect(200);
    expect(quote.body.amounts.buyerTotal).toEqual({ amountMinor: 261_990, currency: 'TRY' });

    await order(alice, '', body).expect(400);
    // Aynı anda iki alıcı: biri rezerve eder, diğeri 409.
    const [first, second] = await Promise.all([
      order(alice, 'alice-key-1', body),
      order(bob, 'bob-key-0001', body),
    ]);
    expect([first.status, second.status].sort()).toEqual([201, 409]);
    const winner = first.status === 201 ? first : second;
    const winnerSession = first.status === 201 ? alice : bob;
    const winnerKey = first.status === 201 ? 'alice-key-1' : 'bob-key-0001';
    // Aynı anahtar: aynı sipariş.
    const replay = await order(winnerSession, winnerKey, body).expect(201);
    expect(replay.body.order.id).toBe(winner.body.order.id);

    const db = h.databases.db('TR');
    expect((await db.listing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe(
      'RESERVED',
    );
    // Rezerve ilan herkese görünür ama aramadan düşer (yalnızca ACTIVE dizinlenir).
    await http().get(`/v1/listings/${listingId}`).set('Host', TR).expect(200);

    const publicId = winner.body.order.id as string;
    const sessionRef = (winner.body.checkout.redirectUrl as string).split('/').at(-1)!;
    await http()
      .post(`/v1/dev/payments/${sessionRef}/complete`)
      .send({ outcome: 'success' })
      .expect(200, { status: 'SUCCEEDED' });

    // Satıcı ödenmiş siparişi görür ve kargo kodu alır.
    const sellerList = await http().get('/v1/orders?role=seller').set(bearer(owner)).expect(200);
    expect(sellerList.body.items).toHaveLength(1);
    expect(sellerList.body.items[0]).toMatchObject({
      status: 'PAID',
      actions: ['ship', 'cancelledBySeller'],
    });
    const shipped = await http()
      .post(`/v1/orders/${publicId}/shipment`)
      .set(bearer(owner))
      .send({ mode: 'PLATFORM', carrier: 'yurtici' })
      .expect(200);
    const tracking = shipped.body.shipment.trackingNumber as string;
    expect(shipped.body.shipment.shipmentCode).toMatch(/^DEV\d{8}$/);

    await http()
      .post(`/v1/dev/shipments/tr/${tracking}/advance`)
      .send({ status: 'ACCEPTED' })
      .expect(200, { status: 'ACCEPTED' });
    await http()
      .post(`/v1/dev/shipments/tr/${tracking}/advance`)
      .send({ status: 'DELIVERED' })
      .expect(200, { status: 'DELIVERED' });
    // Bozuk imzalı kargo bildirimi 400.
    await http()
      .post('/v1/shipping/webhooks/tr/dev')
      .set('Content-Type', 'application/json')
      .set('x-argus-dev-signature', `t=${Date.now()},v1=${'0'.repeat(64)}`)
      .send('{}')
      .expect(400);

    const detail = await http()
      .get(`/v1/orders/${publicId}`)
      .set(bearer(winnerSession))
      .expect(200);
    expect(detail.body).toMatchObject({
      status: 'DELIVERED',
      actions: ['approved', 'issueReported'],
      address: { fullName: 'Ali Veli', phone: '+905327654321' },
      shipment: { status: 'DELIVERED', shipmentCode: null },
    });
    expect(detail.body.events.map((e: { event: string }) => e.event)).toEqual([
      'paid',
      'shipped',
      'delivered',
    ]);
    // Taraf olmayan 404.
    const loser = winnerSession === alice ? bob : alice;
    await http().get(`/v1/orders/${publicId}`).set(bearer(loser)).expect(404);

    await http()
      .post(`/v1/orders/${publicId}/approve`)
      .set(bearer(winnerSession))
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('COMPLETED'));
    expect((await db.listing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe('SOLD');
    expect(await ledger.balance(db, account.sellerAvailable(uuid(owner.user.id)))).toBe(237_500n);
    const trial = await ledger.trialBalance(db);
    expect(trial).toBe(0n);
    expect(
      await db.paymentCommand.count({ where: { orderId: uuid(publicId), type: 'APPROVE' } }),
    ).toBe(1);
  });

  it('ödenmeyen sipariş süresi dolunca düşer; ilan yayına döner, açık sipariş tekilliği serbest', async () => {
    const owner = await seller();
    const listingId = await listing(owner);
    const alice = await buyer('alici@example.com');
    const created = await order(alice, 'pickup-key-1', { listingId, fulfillment: 'PICKUP' }).expect(
      201,
    );
    const later = new Date(Date.now() + 31 * 60_000);
    const result = await h.app.get(OrderTimersService).sweep('TR', later);
    expect(result.paymentExpired).toBe(1);
    const db = h.databases.db('TR');
    expect(
      (await db.order.findUniqueOrThrow({ where: { id: uuid(created.body.order.id) } })).status,
    ).toBe('CANCELLED');
    expect((await db.listing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe(
      'ACTIVE',
    );
    await order(alice, 'pickup-key-2', { listingId, fulfillment: 'PICKUP' }).expect(201);
  });

  it('elden teslim: satıcının kodu, alıcı QR okutur, para satıcıya geçer', async () => {
    const owner = await seller();
    const listingId = await listing(owner);
    const alice = await buyer('alici@example.com');
    const created = await order(alice, 'pickup-key-9', { listingId, fulfillment: 'PICKUP' }).expect(
      201,
    );
    const publicId = created.body.order.id as string;
    const sessionRef = (created.body.checkout.redirectUrl as string).split('/').at(-1)!;
    await http()
      .post(`/v1/dev/payments/${sessionRef}/complete`)
      .send({ outcome: 'success' })
      .expect(200);
    await http().get(`/v1/orders/${publicId}/handover-code`).set(bearer(alice)).expect(404);
    const code = await http()
      .get(`/v1/orders/${publicId}/handover-code`)
      .set(bearer(owner))
      .expect(200);
    await http()
      .post(`/v1/orders/${publicId}/handover`)
      .set(bearer(alice))
      .send({ code: code.body.pin === '000000' ? '111111' : '000000' })
      .expect(422);
    await http()
      .post(`/v1/orders/${publicId}/handover`)
      .set(bearer(alice))
      .send({ code: code.body.qr })
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('COMPLETED'));
    const db = h.databases.db('TR');
    expect((await db.listing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe('SOLD');
    expect(await ledger.trialBalance(db)).toBe(0n);

    // Faz 5e: tutar hemen çekilebilir; ilk çekim personel onayından sonra kuruluşa gider.
    const wallet = await http().get('/v1/me/wallet').set(bearer(owner)).expect(200);
    expect(wallet.body).toMatchObject({
      available: { amountMinor: 237_500, currency: 'TRY' },
      blocked: { amountMinor: 0 },
      payoutReady: true,
    });
    await http()
      .post('/v1/me/withdrawals')
      .set(bearer(owner))
      .send({ amountMinor: 200_000 })
      .expect(400);
    const requested = await http()
      .post('/v1/me/withdrawals')
      .set(bearer(owner))
      .set('Idempotency-Key', 'withdraw-key-1')
      .send({ amountMinor: 200_000 })
      .expect(201);
    expect(requested.body.status).toBe('REVIEW');
    await http()
      .post(`/v1/admin/tr/withdrawals/${requested.body.id as string}/approve`)
      .set(bearer(owner))
      .expect(403);
    const admin = {
      Authorization: `Bearer ${await staffSession(h, 'finans@example.com', ['FINANCE'], ['TR'])}`,
    };
    const queue = await http().get('/v1/admin/tr/withdrawals').set(admin).expect(200);
    expect(queue.body.items).toEqual([expect.objectContaining({ id: requested.body.id })]);
    await http()
      .post(`/v1/admin/tr/withdrawals/${requested.body.id as string}/approve`)
      .set(admin)
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('PENDING'));
    const withdrawalId = uuid(requested.body.id as string);
    await h.app.get(PaymentCommandsService).executePayout('TR', withdrawalId);
    const list = await http().get('/v1/me/withdrawals').set(bearer(owner)).expect(200);
    expect(list.body.items[0]).toMatchObject({ status: 'PAID' });
    const after = await http().get('/v1/me/wallet').set(bearer(owner)).expect(200);
    expect(after.body).toMatchObject({
      available: { amountMinor: 37_500 },
      pending: { amountMinor: 0 },
    });
    expect(await ledger.balance(db, account.payoutsSent)).toBe(200_000n);
    expect(await ledger.trialBalance(db)).toBe(0n);

    // Günlük mutabakat: geliştirme kuruluşu raporu yerel kayıtlardan üretir, fark yok.
    const tomorrow = new Date(Date.now() + 86_400_000);
    const recon = await h.app.get(ReconciliationService).run('TR', tomorrow);
    expect(recon.issues).toBe(0);
    expect(recon.checked).toBeGreaterThanOrEqual(2);
    await http()
      .get('/v1/admin/tr/reconciliation/issues')
      .set(admin)
      .expect(200, { items: [], hasMore: false });
  });
});

describe('BG kapıda ödeme + kontrol', () => {
  it('Econt ofisine kapıda ödemeli sipariş, tahsilat; komisyon cüzdandan, defter dengede', async () => {
    const BG = 'bg.localhost';
    const owner = await buyer('prodavach@example.com', BG);
    const listingId = await listing(owner);
    const ivan = await buyer('ivan@example.com', BG);
    const maria = await buyer('maria@example.com', BG);
    const body = {
      listingId,
      fulfillment: 'CASH_ON_DELIVERY',
      address: {
        kind: 'POINT',
        fullName: 'Иван Петров',
        phone: '0888 123 456',
        carrier: 'econt',
        pointCode: 'SOF-1234',
      },
    };
    const created = await order(ivan, 'cod-key-0001', body, BG).expect(201);
    expect(created.body).toMatchObject({
      checkout: null,
      order: { status: 'AWAITING_SHIPMENT', fulfillment: 'CASH_ON_DELIVERY' },
    });
    // Açık sipariş tekilliği kapıda ödemeyi de kapsar.
    await order(maria, 'cod-key-0002', body, BG).expect(409);

    const publicId = created.body.order.id as string;
    const shipped = await http()
      .post(`/v1/orders/${publicId}/shipment`)
      .set('Host', BG)
      .set(bearer(owner))
      .send({ mode: 'PLATFORM', carrier: 'econt' })
      .expect(200);
    const tracking = shipped.body.shipment.trackingNumber as string;
    for (const status of ['ACCEPTED', 'DELIVERED']) {
      await http()
        .post(`/v1/dev/shipments/bg/${tracking}/advance`)
        .send({ status })
        .expect(200, { status });
    }
    const db = h.databases.db('BG');
    const done = await db.order.findUniqueOrThrow({ where: { id: uuid(publicId) } });
    expect(done.status).toBe('COMPLETED');
    expect((await db.listing.findUniqueOrThrow({ where: { id: listingId } })).status).toBe('SOLD');
    expect(await ledger.balance(db, account.sellerAvailable(uuid(owner.user.id)))).toBe(-12_500n);
    expect(await ledger.balance(db, account.codCourier)).toBe(250_000n);
    expect(await ledger.trialBalance(db)).toBe(0n);
  });
});

describe('BG güvenli ödeme (EUR, Faz 5g)', () => {
  it('EUR emanet → elden teslim → cüzdan → SEPA çekim; bildirimler satıcıya', async () => {
    const BG = 'bg.localhost';
    const owner = await withPhone(h, BG, 'prodavach@example.bg', '+359881234567');
    const auth = { Host: BG, ...bearer(owner) };
    await http()
      .post('/v1/me/kyc/identity')
      .set(auth)
      .send({
        nationalId: '9001151230',
        firstName: 'Мария',
        lastName: 'Иванова',
        birthDate: '1990-01-15',
      })
      .expect(200);
    await http()
      .post('/v1/me/bank-accounts')
      .set(auth)
      .send({ iban: 'BG80BNBG96611020345678', holderName: 'MARIA IVANOVA' })
      .expect(201);
    await http().post('/v1/me/seller-account').set(auth).expect(200);
    const listingId = await listing(owner);
    const ivan = await buyer('ivan@example.bg', BG);

    const created = await order(
      ivan,
      'bg-pickup-key-1',
      { listingId, fulfillment: 'PICKUP' },
      BG,
    ).expect(201);
    const publicId = created.body.order.id as string;
    expect(publicId).toMatch(/^bg_/);
    expect(created.body.order.amounts.buyerTotal.currency).toBe('EUR');
    const sellerNet = created.body.order.amounts.sellerNet as { amountMinor: number };
    const sessionRef = (created.body.checkout.redirectUrl as string).split('/').at(-1)!;
    await http()
      .post(`/v1/dev/payments/${sessionRef}/complete`)
      .send({ outcome: 'success' })
      .expect(200);
    const code = await http().get(`/v1/orders/${publicId}/handover-code`).set(auth).expect(200);
    await http()
      .post(`/v1/orders/${publicId}/handover`)
      .set('Host', BG)
      .set(bearer(ivan))
      .send({ code: code.body.pin })
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('COMPLETED'));

    const wallet = await http().get('/v1/me/wallet').set(auth).expect(200);
    expect(wallet.body.available).toEqual({ amountMinor: sellerNet.amountMinor, currency: 'EUR' });
    // €2.500 satış DAC7 bilgi toplama eşiğini aşar: vergi bilgisi formu çekimden önce (Faz 8c).
    await http()
      .put('/v1/me/tax-info')
      .set(auth)
      .send({ line: 'ул. Витоша 1', city: 'София', postalCode: '1000', country: 'BG' })
      .expect(200);
    const requested = await http()
      .post('/v1/me/withdrawals')
      .set(auth)
      .set('Idempotency-Key', 'bg-withdraw-key-1')
      .send({ amountMinor: sellerNet.amountMinor })
      .expect(201);
    expect(requested.body).toMatchObject({
      status: 'REVIEW',
      amount: { amountMinor: sellerNet.amountMinor, currency: 'EUR' },
    });
    const admin = {
      Authorization: `Bearer ${await staffSession(h, 'finance@example.com', ['ADMIN'], ['BG'])}`,
    };
    // TR yetkilisi BG çekimini onaylayamaz; BG yetkilisi onaylar.
    await http()
      .post(`/v1/admin/bg/withdrawals/${requested.body.id as string}/approve`)
      .set({
        Authorization: `Bearer ${await staffSession(h, 'finans@example.com', ['FINANCE'], ['TR'])}`,
      })
      .expect(403);
    await http()
      .post(`/v1/admin/bg/withdrawals/${requested.body.id as string}/approve`)
      .set(admin)
      .expect(200);
    await h.app.get(PaymentCommandsService).executePayout('BG', uuid(requested.body.id as string));

    const db = h.databases.db('BG');
    const paid = await db.withdrawal.findUniqueOrThrow({
      where: { id: uuid(requested.body.id as string) },
    });
    expect(paid).toMatchObject({ status: 'PAID', currency: 'EUR' });
    const bank = await db.bankAccount.findUniqueOrThrow({ where: { id: paid.bankAccountId } });
    expect(bank.country).toBe('BG');
    expect(await ledger.balance(db, account.payoutsSent)).toBe(BigInt(sellerNet.amountMinor));
    expect(await ledger.trialBalance(db)).toBe(0n);
    expect(await h.databases.db('TR').order.count()).toBe(0);

    const notifications = await db.notification.findMany({
      where: { userId: uuid(owner.user.id) },
      orderBy: { createdAt: 'asc' },
    });
    expect(notifications.map((n) => n.type)).toEqual([
      'orderPaid',
      'orderCompleted',
      'withdrawalPaid',
    ]);
    const bell = await http().get('/v1/notifications').set(auth).expect(200);
    expect(bell.body.items[0]).toMatchObject({
      type: 'withdrawalPaid',
      category: 'orders',
      amount: { amountMinor: sellerNet.amountMinor, currency: 'EUR' },
      target: { page: 'accountWallet' },
    });
  });
});
