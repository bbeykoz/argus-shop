import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { account, ledger } from '../src/ledger/ledger.js';
import { PaymentCommandsService } from '../src/payments/payment-commands.service.js';
import { PaymentsService } from '../src/payments/payments.service.js';
import { withPhone } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 5b (ADR-0031): satıcının kuruluş kaydı (KYC 2), ödeme sayfası taklidi, imzalı bildirimin
 * ham gövdeyle doğrulanması, eş zamanlı bildirim tekrarı ve kuruluş komutları (gerçek DB).
 */
const TR = 'tr.localhost';
let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function seller() {
  const session = await withPhone(h, TR, 'satici@example.com', '+905321234567');
  const auth = bearer(session.accessToken);
  await http().post('/v1/me/seller-account').set(auth).expect(403);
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
  return session;
}

describe('satıcının kuruluş kaydı', () => {
  it('KYC 2 ile alt üye işyeri olur; tekrar zararsız', async () => {
    const session = await seller();
    const auth = bearer(session.accessToken);
    expect((await http().get('/v1/me/seller-account').set(auth).expect(200)).body).toMatchObject({
      status: 'NONE',
    });
    const first = await http().post('/v1/me/seller-account').set(auth).expect(200);
    expect(first.body).toMatchObject({ status: 'ACTIVE', reason: null });
    await http().post('/v1/me/seller-account').set(auth).expect(200);
    const row = await h.databases
      .db('TR')
      .subMerchant.findUniqueOrThrow({ where: { userId: uuid(session.user.id) } });
    expect(row).toMatchObject({ provider: 'dev', status: 'ACTIVE' });
    expect(row.providerRef).toBe(`dev-sm-${uuid(session.user.id)}`);
  });
});

describe('ödeme ve bildirim', () => {
  it('ödeme sayfası → imzalı bildirim → sipariş ödendi; tekrar bildirim ve onay komutu', async () => {
    const session = await seller();
    await http().post('/v1/me/seller-account').set(bearer(session.accessToken)).expect(200);
    const db = h.databases.db('TR');
    const order = await db.order.create({
      data: {
        listingId: randomUUID(),
        listingTitle: 'Siyah deri bot',
        sellerId: uuid(session.user.id),
        buyerId: randomUUID(),
        fulfillment: 'PICKUP',
        currency: 'TRY',
        itemMinor: 250_000n,
        buyerTotalMinor: 250_000n,
        sellerCommissionMinor: 12_500n,
        sellerNetMinor: 237_500n,
        paymentDeadline: new Date(Date.now() + 30 * 60_000),
      },
    });
    const { redirectUrl } = await h.app.get(PaymentsService).startCheckout({
      market: 'TR',
      order,
      buyer: { userId: order.buyerId, email: 'alici@example.com', ip: '127.0.0.1' },
      locale: 'tr',
      returnUrl: 'http://tr.localhost:3000/tr',
    });
    const sessionRef = redirectUrl.split('/').at(-1)!;
    expect(redirectUrl).toBe(`http://tr.localhost:3000/tr/dev-payment/${sessionRef}`);

    const page = await http().get(`/v1/dev/payments/${sessionRef}`).expect(200);
    expect(page.body).toMatchObject({
      market: 'TR',
      status: 'PENDING',
      amount: { amountMinor: 250_000, currency: 'TRY' },
      listingTitle: 'Siyah deri bot',
      // Web taklit sayfası ödemeden sonra sipariş sayfasına döner.
      orderId: expect.stringMatching(/^tr_[0-9a-f-]{36}$/),
    });
    await http().get('/v1/dev/payments/dev_tr_bozuk').expect(404);

    // Bildirim imzası ham gövde üzerinden: gövde değişirse 400.
    const { DevPaymentProvider } = await import('../src/payments/dev-payment.provider.js');
    const dev = new DevPaymentProvider(
      { TR: 'test-payment-webhook-secret-tr-0000000000', BG: 'x'.repeat(40) },
      { TR: '', BG: '' },
    );
    const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
    const signed = dev.simulate(
      {
        sessionRef,
        market: 'TR',
        paymentId: payment.id,
        amountMinor: 250_000,
        currency: 'TRY',
        returnUrl: '',
      },
      'success',
    );
    const post = (body: string | Buffer) =>
      http()
        .post('/v1/payments/webhooks/tr/dev')
        .set('Content-Type', 'application/json')
        .set(signed.headers)
        .send(body.toString());
    await post(signed.rawBody.toString().replace('250000', '1')).expect(400);
    // Eş zamanlı iki teslim: biri işler, diğeri 409 alır (kuruluş sonra yeniden gönderir).
    const results = await Promise.all([post(signed.rawBody), post(signed.rawBody)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    await post(signed.rawBody).expect(200, { duplicate: true });
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe('PAID');
    expect(await db.journalEntry.count()).toBe(1);
    expect(await db.paymentWebhookEvent.count()).toBe(1);

    // Geliştirme sayfasının "öde" düğmesi aynı yoldan: zaten işlenmiş.
    await http()
      .post(`/v1/dev/payments/${sessionRef}/complete`)
      .send({ outcome: 'success' })
      .expect(200, { status: 'SUCCEEDED' });

    // Elden teslim onayı → onay komutu → kuruluşa gönderilir.
    const { OrderTransitions } = await import('../src/orders/order-transitions.service.js');
    await h.app
      .get(OrderTransitions)
      .apply('TR', order.id, 'handedOver', { actor: 'BUYER', actorId: order.buyerId });
    const command = await db.paymentCommand.findFirstOrThrow({ where: { orderId: order.id } });
    expect(command).toMatchObject({ type: 'APPROVE', status: 'PENDING' });
    expect(await h.app.get(PaymentCommandsService).execute('TR', command.id)).toBe('DONE');
    expect(await ledger.balance(db, account.sellerAvailable(order.sellerId))).toBe(237_500n);
    expect(await ledger.trialBalance(db)).toBe(0n);
  });
});
