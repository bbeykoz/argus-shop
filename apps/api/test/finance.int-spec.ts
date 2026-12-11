import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { account, ledger } from '../src/ledger/ledger.js';
import { localDate } from '../src/orders/deadlines.js';
import { PaymentCommandsService } from '../src/payments/payment-commands.service.js';
import { staffSession, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 8b (ADR-0053): finans panosu (gerçek veritabanında günlük seriler ve anlık bakiyeler),
 * çekim onay ve ret kuyruğu, başarısız kuruluş komutlarını yeniden deneme veya elle çözme ve
 * mutabakat farklarını çözüldü işaretleme. Hepsi FINANCE rolü ister ve denetim kaydı bırakır.
 */
const TR = 'tr.localhost';
let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');
const db = () => h.databases.db('TR');

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function seller(): Promise<Session> {
  const session = await withPhone(h, TR, 'satici@example.com', '+905321234567');
  const auth = bearer(session.accessToken);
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

/** Ödenmiş ve satıcıya aktarılmış bir sipariş kadar defter hareketi. */
async function settledSale(sellerId: string, key: string) {
  const orderId = randomUUID();
  await ledger.post(db(), {
    kind: 'order.paid',
    idempotencyKey: `${key}:paid`,
    currency: 'TRY',
    orderId,
    lines: [
      { account: account.buyerPayments, amountMinor: -300_000n },
      { account: account.escrow, amountMinor: 300_000n },
    ],
  });
  await ledger.post(db(), {
    kind: 'order.released',
    idempotencyKey: `${key}:released`,
    currency: 'TRY',
    orderId,
    lines: [
      { account: account.escrow, amountMinor: -300_000n },
      { account: account.sellerAvailable(sellerId), amountMinor: 285_000n },
      { account: account.commission, amountMinor: 15_000n },
    ],
  });
}

const withdraw = (owner: Session, key: string) =>
  http()
    .post('/v1/me/withdrawals')
    .set(bearer(owner.accessToken))
    .set('Idempotency-Key', key)
    .send({ amountMinor: 200_000 })
    .expect(201);

describe('finans panosu ve çekim kuyruğu', () => {
  it('pano gerçek defterden; çekim reddi ve onayı denetlenir; diğer roller 403', async () => {
    const owner = await seller();
    const sellerId = uuid(owner.user.id);
    await settledSale(sellerId, 'sale-1');
    const finance = bearer(await staffSession(h, 'finans@example.com', ['FINANCE'], ['TR']));

    const mod = bearer(await staffSession(h, 'mod@example.com', ['MODERATOR'], ['TR']));
    await http().get('/v1/admin/tr/finance/overview').set(mod).expect(403);
    await http().get('/v1/admin/tr/withdrawals').set(mod).expect(403);
    await http().get('/v1/admin/bg/finance/overview').set(finance).expect(403);

    const first = await withdraw(owner, 'withdraw-key-1');
    expect(first.body.status).toBe('REVIEW');

    const today = localDate(new Date(), 'Europe/Istanbul');
    const overview = await http()
      .get('/v1/admin/tr/finance/overview')
      .query({ from: today, to: today })
      .set(finance)
      .expect(200);
    expect(overview.body).toMatchObject({
      range: { from: today, to: today },
      currency: 'TRY',
      snapshot: {
        escrow: { amountMinor: 0 },
        sellerAvailable: { amountMinor: 85_000 },
        payoutsInProgress: { amountMinor: 200_000 },
      },
      totals: {
        collections: { amountMinor: 300_000, currency: 'TRY' },
        commission: { amountMinor: 15_000 },
        payouts: { amountMinor: 0 },
        refunds: { amountMinor: 0 },
      },
      refundRate: { byAmount: 0, byOrders: null },
      daily: [{ day: today, collections: 300_000, commission: 15_000 }],
      alerts: { withdrawalsInReview: 1, failedCommands: 0, openReconciliationIssues: 0 },
    });

    const queue = await http().get('/v1/admin/tr/withdrawals').set(finance).expect(200);
    expect(queue.body).toMatchObject({
      hasMore: false,
      items: [
        {
          id: first.body.id,
          status: 'REVIEW',
          amount: { amountMinor: 200_000, currency: 'TRY' },
          iban: expect.stringMatching(/^TR.*1326$/),
          seller: { id: sellerId, kycLevel: 2, accountAgeDays: 0 },
        },
      ],
    });

    const path = `/v1/admin/tr/withdrawals/${first.body.id as string}`;
    await http().post(`${path}/reject`).set(finance).send({ note: 'kısa' }).expect(400);
    await http()
      .post(`${path}/reject`)
      .set(finance)
      .send({ note: 'Hesap sahibi adı satıcıyla uyuşmuyor.' })
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('REJECTED'));
    await http().post(`${path}/approve`).set(finance).expect(409);
    expect(await ledger.balance(db(), account.sellerAvailable(sellerId))).toBe(285_000n);

    const second = await withdraw(owner, 'withdraw-key-2');
    await http()
      .post(`/v1/admin/tr/withdrawals/${second.body.id as string}/approve`)
      .set(finance)
      .expect(200)
      .expect((r) => expect(r.body.status).toBe('PENDING'));

    const audits = await db().auditLog.findMany({
      where: { action: { startsWith: 'finance.' } },
      orderBy: { createdAt: 'asc' },
    });
    expect(audits.map((a) => [a.action, a.targetId])).toEqual([
      ['finance.withdrawal_rejected', uuid(first.body.id as string)],
      ['finance.withdrawal_approved', uuid(second.body.id as string)],
    ]);
  });
});

describe('başarısız kuruluş komutları ve mutabakat', () => {
  it('yeniden dene kuruluşa tekrar gönderir; elle çözüldü not ister; fark çözülür', async () => {
    const finance = bearer(await staffSession(h, 'finans@example.com', ['FINANCE'], ['TR']));
    const payment = await db().payment.create({
      data: {
        orderId: randomUUID(),
        provider: 'dev',
        providerRef: 'dev-pay-1',
        status: 'SUCCEEDED',
        amountMinor: 300_000n,
        currency: 'TRY',
      },
    });
    const failed = (type: 'APPROVE' | 'REFUND') =>
      db().paymentCommand.create({
        data: {
          orderId: payment.orderId,
          paymentId: payment.id,
          type,
          status: 'FAILED',
          amountMinor: 300_000n,
          currency: 'TRY',
          attempts: 5,
          lastError: 'timeout',
        },
      });
    const approve = await failed('APPROVE');
    const refund = await failed('REFUND');

    const list = await http().get('/v1/admin/tr/payment-commands').set(finance).expect(200);
    expect(list.body.items).toHaveLength(2);
    expect(list.body.items[0]).toMatchObject({ status: 'FAILED', lastError: 'timeout' });

    await http()
      .post(`/v1/admin/tr/payment-commands/tr_${approve.id}/retry`)
      .set(finance)
      .expect(204);
    await h.app.get(PaymentCommandsService).execute('TR', approve.id);
    expect(
      await db().paymentCommand.findUniqueOrThrow({ where: { id: approve.id } }),
    ).toMatchObject({ status: 'DONE', providerRef: `dev-approve-${approve.id}` });
    await http()
      .post(`/v1/admin/tr/payment-commands/tr_${approve.id}/retry`)
      .set(finance)
      .expect(409);

    const resolvePath = `/v1/admin/tr/payment-commands/tr_${refund.id}/resolve`;
    await http().post(resolvePath).set(finance).send({ note: 'kısa' }).expect(400);
    await http()
      .post(resolvePath)
      .set(finance)
      .send({ note: 'İade kuruluş panelinden elle yapıldı.' })
      .expect(204);
    const resolved = await http()
      .get('/v1/admin/tr/payment-commands?view=RESOLVED')
      .set(finance)
      .expect(200);
    expect(resolved.body.items).toEqual([
      expect.objectContaining({
        id: `tr_${refund.id}`,
        resolutionNote: 'İade kuruluş panelinden elle yapıldı.',
      }),
    ]);
    await http()
      .get('/v1/admin/tr/payment-commands')
      .set(finance)
      .expect(200, { items: [], hasMore: false });

    const run = await db().reconciliationRun.create({
      data: { day: new Date('2026-12-10T00:00:00Z'), checked: 3, issueCount: 1 },
    });
    const issue = await db().reconciliationIssue.create({
      data: {
        runId: run.id,
        kind: 'AMOUNT_MISMATCH',
        entity: 'charge',
        reference: 'dev-pay-1',
        expectedMinor: 300_000n,
        actualMinor: 299_000n,
        currency: 'TRY',
      },
    });
    const open = await http().get('/v1/admin/tr/reconciliation/issues').set(finance).expect(200);
    expect(open.body.items).toEqual([
      expect.objectContaining({
        id: `tr_${issue.id}`,
        day: '2026-12-10',
        expected: { amountMinor: 300_000, currency: 'TRY' },
        actual: { amountMinor: 299_000, currency: 'TRY' },
      }),
    ]);
    const issuePath = `/v1/admin/tr/reconciliation/issues/tr_${issue.id}/resolve`;
    const note = { note: 'Kuruluş raporu ertesi gün düzeltildi.' };
    await http().post(issuePath).set(finance).send(note).expect(204);
    await http().post(issuePath).set(finance).send(note).expect(409);
    await http()
      .get('/v1/admin/tr/reconciliation/issues?view=resolved')
      .set(finance)
      .expect(200)
      .expect((r) => expect(r.body.items).toHaveLength(1));

    const actions = await db().auditLog.findMany({
      where: { action: { startsWith: 'finance.' } },
      orderBy: { createdAt: 'asc' },
    });
    expect(actions.map((a) => a.action)).toEqual([
      'finance.command_retried',
      'finance.command_resolved',
      'finance.reconciliation_resolved',
    ]);
  });
});
