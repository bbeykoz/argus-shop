import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { account, ledger } from '../src/ledger/ledger.js';
import { OrderTimersService } from '../src/orders/order-timers.service.js';
import { signedUp, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 8h (ADR-0060): araç ve emlak kaporası. Kapora kategorisinde tam tutarlı güvenli ödeme
 * kapalı; alıcı KYC 2 ile kaporayı öder, satıcı noter/tapu randevusunu girer, randevu geçince
 * alıcı onaylar veya sorun bildirir; alıcı vazgeçerse kapora satıcıya, satıcı vazgeçerse veya
 * süresinde randevu girmezse alıcıya döner.
 */
const TR = 'tr.localhost';
const CARS = stableId('category:vehicles.cars');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');
const db = () => h.databases.db('TR');
const timers = () => h.app.get(OrderTimersService);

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

async function buyer(kycLevel = 2): Promise<Session> {
  const session = await signedUp(h, TR, 'alici@example.com');
  await db().user.update({ where: { id: uuid(session.user.id) }, data: { kycLevel } });
  return session;
}

/** 1.000.000 ₺ araç, 20.000 ₺ kapora. */
async function car(owner: Session) {
  const row = await db().listing.create({
    data: {
      id: randomUUID(),
      sellerId: uuid(owner.user.id),
      categoryId: CARS,
      status: 'ACTIVE',
      title: '2019 model sedan, tek sahibinden',
      description: 'Bakımları yetkili serviste yapıldı, boyasız, değişensiz.',
      originalLocale: 'tr',
      priceMinor: 100_000_000n,
      depositMinor: 2_000_000n,
      currency: 'TRY',
      delivery: [],
      safePayment: true,
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * DAY),
    },
  });
  return row.id;
}

/** Kapora siparişi açar ve ödemeyi tamamlar. */
async function paidDeposit(alice: Session, listingId: string, key = 'deposit-key-1') {
  const created = await http()
    .post('/v1/orders')
    .set(bearer(alice))
    .set('Idempotency-Key', key)
    .send({ listingId, fulfillment: 'DEPOSIT' })
    .expect(201);
  const ref = (created.body.checkout.redirectUrl as string).split('/').at(-1)!;
  await http()
    .post(`/v1/dev/payments/${ref}/complete`)
    .send({ outcome: 'success' })
    .expect(200, { status: 'SUCCEEDED' });
  return created.body.order.id as string;
}

const status = async (publicId: string) =>
  (await db().order.findUniqueOrThrow({ where: { id: uuid(publicId) } })).status;
const listingStatus = async (id: string) =>
  (await db().listing.findUniqueOrThrow({ where: { id } })).status;
const notified = (session: Session, type: string) =>
  db().notification.count({ where: { userId: uuid(session.user.id), type } });

describe('kapora', () => {
  it('KYC 2 ile kapora → randevu → randevu geçer → alıcı onayı; ilan satıldı, defter dengede', async () => {
    const owner = await seller();
    const listingId = await car(owner);
    const alice = await buyer(1);
    const quote = (fulfillment: string) =>
      http().post('/v1/orders/quote').set(bearer(alice)).send({ listingId, fulfillment });

    // Kapora kategorisinde tam tutarlı güvenli ödeme kapalı.
    await quote('PICKUP')
      .expect(409)
      .expect((r) => expect(r.body.code).toBe('payment.errors.depositOnly'));
    // Kapora ek kimlik doğrulaması ister.
    await quote('DEPOSIT')
      .expect(403)
      .expect((r) => expect(r.body.code).toBe('kyc.errors.levelRequired'));
    await db().user.update({ where: { id: uuid(alice.user.id) }, data: { kycLevel: 2 } });
    const quoted = await quote('DEPOSIT').expect(200);
    expect(quoted.body.amounts).toMatchObject({
      item: { amountMinor: 2_000_000, currency: 'TRY' },
      buyerServiceFee: { amountMinor: 25_000 },
      buyerTotal: { amountMinor: 2_025_000 },
      sellerCommission: { amountMinor: 0 },
      sellerNet: { amountMinor: 2_000_000 },
    });

    const orderId = await paidDeposit(alice, listingId);
    expect(await listingStatus(listingId)).toBe('RESERVED');
    expect(await notified(owner, 'depositPaid')).toBe(1);
    expect(await notified(owner, 'orderPaid')).toBe(0);
    const paid = await db().order.findUniqueOrThrow({ where: { id: uuid(orderId) } });
    expect(paid.autoRefundAt!.getTime() - paid.paidAt!.getTime()).toBe(14 * DAY);

    const sellerView = await http().get(`/v1/orders/${orderId}`).set(bearer(owner)).expect(200);
    expect(sellerView.body).toMatchObject({
      status: 'PAID',
      fulfillment: 'DEPOSIT',
      appointment: { at: null, kind: null, note: null, changes: 0 },
      actions: ['appointment', 'cancelledBySeller'],
    });
    // Alıcı iptal edemez (iade değil): yalnızca vazgeçer, kapora satıcıya geçer.
    const buyerView = await http().get(`/v1/orders/${orderId}`).set(bearer(alice)).expect(200);
    expect(buyerView.body.actions).toEqual(['depositForfeited']);
    await http().post(`/v1/orders/${orderId}/cancel`).set(bearer(alice)).expect(409);

    const url = `/v1/orders/${orderId}/appointment`;
    const now = Date.now();
    const appointment = (at: number, kind = 'NOTARY') => ({
      at: new Date(at).toISOString(),
      kind,
      note: 'Kadıköy 5. Noterliği, Söğütlüçeşme Cad.',
    });
    await http()
      .put(url)
      .set(bearer(alice))
      .send(appointment(now + 3 * DAY))
      .expect(409);
    await http()
      .put(url)
      .set(bearer(owner))
      .send(appointment(now - HOUR))
      .expect(400);
    await http()
      .put(url)
      .set(bearer(owner))
      .send(appointment(now + 31 * DAY))
      .expect(400);
    const set = await http()
      .put(url)
      .set(bearer(owner))
      .send(appointment(now + 3 * DAY))
      .expect(200);
    expect(set.body.appointment).toMatchObject({ kind: 'NOTARY', changes: 0 });
    expect(await notified(alice, 'depositAppointment')).toBe(1);
    // Değişiklik sınırı: 2.
    const at = now + 4 * DAY;
    await http()
      .put(url)
      .set(bearer(owner))
      .send(appointment(now + 5 * DAY))
      .expect(200);
    await http().put(url).set(bearer(owner)).send(appointment(at)).expect(200);
    await http()
      .put(url)
      .set(bearer(owner))
      .send(appointment(now + 6 * DAY))
      .expect(409)
      .expect((r) => expect(r.body.code).toBe('payment.errors.rescheduleLimit'));
    const scheduled = await db().order.findUniqueOrThrow({ where: { id: uuid(orderId) } });
    expect(scheduled).toMatchObject({ appointmentChanges: 2, autoRefundAt: null });
    expect(scheduled.appointmentAt!.getTime()).toBe(at);

    // Randevudan 10 saat önce iki tarafa bir kez hatırlatma.
    expect((await timers().sweep('TR', new Date(at - 10 * HOUR))).appointmentReminders).toBe(1);
    expect((await timers().sweep('TR', new Date(at - 5 * HOUR))).appointmentReminders).toBe(0);
    expect(await notified(alice, 'depositAppointmentSoon')).toBe(1);
    expect(await notified(owner, 'depositAppointmentSoon')).toBe(1);
    // Ödemeden 14 gün sonra bile randevu girildiyse otomatik iade yok.
    expect((await timers().sweep('TR', new Date(at - HOUR))).appointmentsPassed).toBe(0);
    expect((await timers().sweep('TR', new Date(at + 60_000))).appointmentsPassed).toBe(1);
    const due = await db().order.findUniqueOrThrow({ where: { id: uuid(orderId) } });
    expect(due.status).toBe('DELIVERED');
    expect(due.approveDeadline!.getTime() - due.deliveredAt!.getTime()).toBe(72 * HOUR);
    expect(await notified(alice, 'depositDue')).toBe(1);
    // Randevu geçince değiştirilemez.
    await http()
      .put(url)
      .set(bearer(owner))
      .send(appointment(at + DAY))
      .expect(409);

    const delivered = await http().get(`/v1/orders/${orderId}`).set(bearer(alice)).expect(200);
    expect(delivered.body.actions).toEqual(['approved', 'issueReported', 'depositForfeited']);
    await http()
      .post(`/v1/orders/${orderId}/approve`)
      .set(bearer(alice))
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('COMPLETED'));
    expect(await listingStatus(listingId)).toBe('SOLD');
    expect(await ledger.balance(db(), account.sellerAvailable(uuid(owner.user.id)))).toBe(
      2_000_000n,
    );
    expect(await ledger.balance(db(), account.commission)).toBe(25_000n);
    expect(await ledger.trialBalance(db())).toBe(0n);
  });

  it('alıcı vazgeçerse kapora satıcıya geçer, ilan yeniden yayında', async () => {
    const owner = await seller();
    const listingId = await car(owner);
    const alice = await buyer();
    const orderId = await paidDeposit(alice, listingId);
    // Satıcı alıcı adına vazgeçemez.
    await http().post(`/v1/orders/${orderId}/deposit/forfeit`).set(bearer(owner)).expect(409);
    await http()
      .post(`/v1/orders/${orderId}/deposit/forfeit`)
      .set(bearer(alice))
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('COMPLETED'));
    expect(await listingStatus(listingId)).toBe('ACTIVE');
    expect(await ledger.balance(db(), account.sellerAvailable(uuid(owner.user.id)))).toBe(
      2_000_000n,
    );
    expect(await notified(owner, 'depositForfeited')).toBe(1);
    expect(await ledger.trialBalance(db())).toBe(0n);
  });

  it('satıcı süresinde randevu girmezse kapora hizmet bedeliyle alıcıya iade edilir', async () => {
    const owner = await seller();
    const listingId = await car(owner);
    const alice = await buyer();
    const orderId = await paidDeposit(alice, listingId);
    const later = new Date(Date.now() + 14 * DAY + HOUR);
    expect((await timers().sweep('TR', later)).autoRefunded).toBe(1);
    expect(await status(orderId)).toBe('REFUNDED');
    expect(await listingStatus(listingId)).toBe('ACTIVE');
    expect(await ledger.balance(db(), account.refunds)).toBe(2_025_000n);
    expect(await ledger.trialBalance(db())).toBe(0n);
  });

  it('satış olmadı: kanıtsız sorun bildirimi, satıcı kabul eder, iade kargosuz', async () => {
    const owner = await seller();
    const listingId = await car(owner);
    const alice = await buyer();
    const orderId = await paidDeposit(alice, listingId);
    const at = Date.now() + 2 * DAY;
    await http()
      .put(`/v1/orders/${orderId}/appointment`)
      .set(bearer(owner))
      .send({ at: new Date(at).toISOString(), kind: 'NOTARY', note: 'Beşiktaş 2. Noterliği' })
      .expect(200);
    await timers().sweep('TR', new Date(at + 60_000));
    expect(await status(orderId)).toBe('DELIVERED');

    const url = `/v1/orders/${orderId}/dispute`;
    const description = 'Satıcı noterliğe gelmedi, telefonlara da çıkmadı.';
    // Kaporada kargo sebepleri seçilemez.
    await http().post(url).set(bearer(alice)).send({ reason: 'DAMAGED', description }).expect(400);
    await http()
      .post(url)
      .set(bearer(alice))
      .send({ reason: 'DEAL_NOT_COMPLETED', description })
      .expect(201);
    const view = await http().get(url).set(bearer(owner)).expect(200);
    expect(view.body.needsReturn).toBe(false);
    await http()
      .post(`${url}/accept`)
      .set(bearer(owner))
      .send({})
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('RESOLVED'));
    expect(await status(orderId)).toBe('REFUNDED');
    expect(await listingStatus(listingId)).toBe('ACTIVE');
    expect(await ledger.balance(db(), account.refunds)).toBe(2_025_000n);
    expect(await ledger.trialBalance(db())).toBe(0n);
  });
});
