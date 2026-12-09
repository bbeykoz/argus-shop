import { rejection } from '../../test/kyc-helpers.js';
import { memoryRouter } from '../../test/memory-db.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { account, ledger } from '../ledger/ledger.js';
import { OrderTransitions } from '../orders/order-transitions.service.js';
import { testEnv } from '../test-env.js';
import {
  DEV_SIGNATURE_HEADER,
  DevPaymentProvider,
  devSessionRef,
  parseDevSessionRef,
} from './dev-payment.provider.js';
import { PaymentCommandsService } from './payment-commands.service.js';
import { PaymentProviders, WebhookSignatureError } from './payment.provider.js';
import { PaymentWebhooksService } from './payment-webhooks.service.js';
import { PaymentsService } from './payments.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const SELLER = id(1);
const BUYER = id(2);
const NOW = new Date('2026-12-09T07:00:00Z');
const SECRETS = { TR: 'secret-tr-'.padEnd(40, 'x'), BG: 'secret-bg-'.padEnd(40, 'y') };
const BASE = { TR: 'http://tr.localhost:3000', BG: 'http://bg.localhost:3000' };

async function setup(options: { sellerReady?: boolean } = {}) {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const dev = new DevPaymentProvider(SECRETS, BASE);
  const providers = new PaymentProviders({ TR: dev, BG: dev });
  const queue = { enqueue: vi.fn(async () => undefined) };
  const notifier = { transition: vi.fn(async () => undefined), withdrawal: vi.fn() };
  const transitions = new OrderTransitions(databases, queue as never, notifier as never);
  const webhooks = new PaymentWebhooksService(databases, providers, transitions, queue as never);
  const payments = new PaymentsService(databases, providers, new PiiCrypto(testEnv()));
  const commands = new PaymentCommandsService(databases, providers, notifier as never);
  const db = dbs.TR;
  if (options.sellerReady !== false) {
    await db.subMerchant.create({
      data: { userId: SELLER, provider: 'dev', providerRef: 'dev-sm-1', status: 'ACTIVE' },
    });
  }
  const order = await db.order.create({
    data: {
      listingId: id(10),
      listingTitle: 'Siyah deri bot',
      sellerId: SELLER,
      buyerId: BUYER,
      fulfillment: 'SHIPPING',
      currency: 'TRY',
      itemMinor: 250_000n,
      shippingMinor: 9_990n,
      buyerTotalMinor: 259_990n,
      sellerCommissionMinor: 12_500n,
      sellerNetMinor: 237_500n,
      paymentDeadline: new Date(Date.now() + 30 * 60_000),
    },
  });
  const start = () =>
    payments.startCheckout({
      market: 'TR',
      order: order as never,
      buyer: { userId: BUYER, email: 'alici@example.com', ip: '127.0.0.1' },
      locale: 'tr',
      returnUrl: 'http://tr.localhost:3000/tr/siparislerim',
    });
  /** Geliştirme ödeme sayfasında "öde" veya "reddet". */
  const pay = async (paymentId: string, outcome: 'success' | 'failure' = 'success') => {
    const payment = await db.payment.findUniqueOrThrow({ where: { id: paymentId } });
    const signed = dev.simulate(
      {
        sessionRef: payment.sessionRef as string,
        market: 'TR',
        paymentId,
        amountMinor: Number(payment.amountMinor),
        currency: 'TRY',
        returnUrl: '',
      },
      outcome,
    );
    return { signed, result: () => webhooks.handle('TR', 'dev', signed.headers, signed.rawBody) };
  };
  return { db, dev, order, start, pay, webhooks, transitions, commands, queue, payments };
}

describe('DevPaymentProvider', () => {
  it('oturum adresi marketi taşır; imza, zaman aşımı ve değiştirilmiş gövde', () => {
    const ref = devSessionRef('BG', id(5));
    expect(parseDevSessionRef(ref)).toEqual({ market: 'BG', paymentId: id(5) });
    expect(parseDevSessionRef('dev_xx_1')).toBeUndefined();

    let now = NOW;
    const dev = new DevPaymentProvider(SECRETS, BASE, () => now);
    const session = {
      sessionRef: ref,
      market: 'BG' as const,
      paymentId: id(5),
      amountMinor: 1_000,
      currency: 'EUR',
      returnUrl: '',
    };
    const signed = dev.simulate(session, 'success');
    expect(dev.webhook({ market: 'BG', ...signed })).toMatchObject({
      type: 'payment.succeeded',
      amount: { amountMinor: 1_000, currency: 'EUR' },
    });
    // Başka marketin anahtarıyla imza tutmaz.
    expect(() => dev.webhook({ market: 'TR', ...signed })).toThrow(WebhookSignatureError);
    const tampered = Buffer.from(signed.rawBody.toString().replace('1000', '1'));
    expect(() => dev.webhook({ market: 'BG', headers: signed.headers, rawBody: tampered })).toThrow(
      WebhookSignatureError,
    );
    expect(() => dev.webhook({ market: 'BG', headers: {}, rawBody: signed.rawBody })).toThrow(
      WebhookSignatureError,
    );
    now = new Date(NOW.getTime() + 6 * 60_000);
    expect(() => dev.webhook({ market: 'BG', ...signed })).toThrow(/zaman aşımı/);
    // 13,13 tutarı reddedilir (olumsuz akış denemesi).
    expect(dev.simulate({ ...session, amountMinor: 1313 }, 'success').rawBody.toString()).toContain(
      'payment.failed',
    );
    expect(signed.headers[DEV_SIGNATURE_HEADER]).toMatch(/^t=\d+,v1=[0-9a-f]{64}$/);
  });
});

describe('PaymentsService.startCheckout', () => {
  it('ödeme denemesi açar, kuruluş sayfasına yönlendirir', async () => {
    const s = await setup();
    const started = await s.start();
    expect(started.redirectUrl).toBe(
      `http://tr.localhost:3000/tr/dev-payment/dev_tr_${started.paymentId}`,
    );
    expect(s.db.payment.rows[0]).toMatchObject({
      status: 'PENDING',
      amountMinor: 259_990n,
      sessionRef: `dev_tr_${started.paymentId}`,
    });
  });

  it('satıcı hazır değil veya sipariş ödenemez: 409', async () => {
    const s = await setup({ sellerReady: false });
    expect((await rejection(s.start())).key).toBe('payment.errors.sellerNotReady');
    const t = await setup();
    await t.db.order.update({ where: { id: t.order.id }, data: { status: 'CANCELLED' } });
    t.order.status = 'CANCELLED';
    expect((await rejection(t.start())).key).toBe('payment.errors.notPayable');
  });
});

describe('PaymentWebhooksService', () => {
  it('başarılı ödeme siparişi öder; aynı bildirim ikinci kez işlenmez', async () => {
    const s = await setup();
    const { paymentId } = await s.start();
    const { result } = await s.pay(paymentId);
    expect(await result()).toEqual({ duplicate: false });
    expect(await s.db.order.findUnique({ where: { id: s.order.id } })).toMatchObject({
      status: 'PAID',
    });
    expect(s.db.payment.rows[0]).toMatchObject({
      status: 'SUCCEEDED',
      providerRef: `dev-pay-${paymentId}`,
      itemRef: `dev-item-${paymentId}`,
    });
    expect(await result()).toEqual({ duplicate: true });
    expect(s.db.journalEntry.rows).toHaveLength(1);
    expect(s.db.orderEvent.rows[0]?.metadata).toMatchObject({ paymentId });
  });

  it('kart reddi: ödeme başarısız, sipariş bekler; yeni deneme açılabilir', async () => {
    const s = await setup();
    const first = await s.start();
    await (await s.pay(first.paymentId, 'failure')).result();
    expect(s.db.payment.rows[0]).toMatchObject({ status: 'FAILED', failureCode: 'card_declined' });
    expect((await s.db.order.findUnique({ where: { id: s.order.id } }))?.status).toBe(
      'PENDING_PAYMENT',
    );
    const second = await s.start();
    await (await s.pay(second.paymentId)).result();
    expect((await s.db.order.findUnique({ where: { id: s.order.id } }))?.status).toBe('PAID');
  });

  it('geçersiz imza 400; yanlış kuruluş adı 404', async () => {
    const s = await setup();
    const { paymentId } = await s.start();
    const { signed } = await s.pay(paymentId);
    const bad = s.webhooks.handle('TR', 'dev', {}, signed.rawBody);
    expect((await rejection(bad)).key).toBe('payment.errors.webhookRejected');
    const other = s.webhooks.handle('TR', 'iyzico', signed.headers, signed.rawBody);
    expect((await rejection(other)).getStatus()).toBe(404);
    expect(s.db.paymentWebhookEvent.rows).toHaveLength(0);
  });

  it('tutar uyuşmazlığı: sipariş ödenmez, olay hatayla kaydedilir', async () => {
    const s = await setup();
    const { paymentId } = await s.start();
    await s.db.payment.update({ where: { id: paymentId }, data: { amountMinor: 1n } });
    const { result } = await s.pay(paymentId);
    await s.db.payment.update({ where: { id: paymentId }, data: { amountMinor: 259_990n } });
    // İmzalı gövde 1 kuruş diyor, ödeme kaydı 2.599,90 ₺.
    await expect(result()).rejects.toThrow(/uyuşmuyor/);
    expect(s.db.paymentWebhookEvent.rows[0]).toMatchObject({ processedAt: null });
    expect(s.db.paymentWebhookEvent.rows[0]?.error).toMatch(/uyuşmuyor/);
    expect((await s.db.order.findUnique({ where: { id: s.order.id } }))?.status).toBe(
      'PENDING_PAYMENT',
    );
  });

  it('sipariş düştükten sonra gelen ödeme: defterde bloke + iade, iade komutu', async () => {
    const s = await setup();
    const { paymentId } = await s.start();
    await s.db.order.update({ where: { id: s.order.id }, data: { status: 'CANCELLED' } });
    await (await s.pay(paymentId)).result();
    expect(s.db.payment.rows[0]).toMatchObject({ status: 'SUCCEEDED', late: true });
    expect(s.db.paymentCommand.rows).toEqual([
      expect.objectContaining({ type: 'REFUND', amountMinor: 259_990n, status: 'PENDING' }),
    ]);
    expect(await ledger.balance(s.db as never, account.refunds)).toBe(259_990n);
    expect(await ledger.balance(s.db as never, account.escrow)).toBe(0n);
    expect(s.queue.enqueue).toHaveBeenCalledWith('TR', s.db.paymentCommand.rows[0]?.id);
  });

  it('çift ödeme: ikinci başarılı ödeme iade edilir', async () => {
    const s = await setup();
    const first = await s.start();
    const second = await s.start();
    await (await s.pay(first.paymentId)).result();
    await (await s.pay(second.paymentId)).result();
    expect(s.db.payment.rows.map((p) => [p.id, p.late])).toEqual([
      [first.paymentId, false],
      [second.paymentId, true],
    ]);
    expect(s.db.paymentCommand.rows.map((c) => [c.paymentId, c.type])).toEqual([
      [second.paymentId, 'REFUND'],
    ]);
  });

  it('alt üye işyeri durumu bildirimle güncellenir', async () => {
    const s = await setup();
    const rawBody = Buffer.from(
      JSON.stringify({
        id: 'evt_sm',
        type: 'subMerchant.updated',
        providerRef: 'dev-sm-1',
        status: 'REJECTED',
        reason: 'iban_mismatch',
      }),
    );
    const timestamp = String(Date.now());
    const { createHmac } = await import('node:crypto');
    const signature = createHmac('sha256', SECRETS.TR)
      .update(`${timestamp}.`)
      .update(rawBody)
      .digest('hex');
    await s.webhooks.handle(
      'TR',
      'dev',
      { [DEV_SIGNATURE_HEADER]: `t=${timestamp},v1=${signature}` },
      rawBody,
    );
    expect(s.db.subMerchant.rows[0]).toMatchObject({ status: 'REJECTED', reason: 'iban_mismatch' });
  });
});

describe('kuruluş komutları', () => {
  async function paidOrder() {
    const s = await setup();
    const { paymentId } = await s.start();
    await (await s.pay(paymentId)).result();
    return { ...s, paymentId };
  }

  it('tamamlanınca onay komutu, iadede iade komutu; komut gönderilir ve tekrar gitmez', async () => {
    const s = await paidOrder();
    await s.transitions.apply('TR', s.order.id as string, 'shipped', {
      actor: 'SELLER',
      actorId: SELLER,
    });
    await s.transitions.apply('TR', s.order.id as string, 'delivered', { actor: 'SYSTEM' });
    await s.transitions.apply('TR', s.order.id as string, 'approved', {
      actor: 'BUYER',
      actorId: BUYER,
    });
    const command = s.db.paymentCommand.rows[0]!;
    expect(command).toMatchObject({ type: 'APPROVE', amountMinor: 237_500n, status: 'PENDING' });
    expect(s.queue.enqueue).toHaveBeenCalledWith('TR', command.id);
    expect(await s.commands.execute('TR', command.id as string)).toBe('DONE');
    expect(s.db.paymentCommand.rows[0]).toMatchObject({
      status: 'DONE',
      attempts: 1,
      providerRef: `dev-approve-${command.id}`,
    });
    expect(await s.commands.execute('TR', command.id as string)).toBe('SKIPPED');

    const t = await paidOrder();
    await t.transitions.apply('TR', t.order.id as string, 'cancelledBySeller', {
      actor: 'SELLER',
      actorId: SELLER,
    });
    expect(t.db.paymentCommand.rows[0]).toMatchObject({ type: 'REFUND', amountMinor: 259_990n });
  });

  it('kuruluş reddi FAILED; denemeler tükenince FAILED; bekleyenler taranır', async () => {
    const s = await paidOrder();
    await s.transitions.apply('TR', s.order.id as string, 'cancelledBySeller', {
      actor: 'SELLER',
      actorId: SELLER,
    });
    const commandId = s.db.paymentCommand.rows[0]!.id as string;
    s.dev.refund = async () => ({ status: 'FAILED', reason: 'already_refunded' });
    expect(await s.commands.execute('TR', commandId)).toBe('FAILED');
    expect(s.db.paymentCommand.rows[0]).toMatchObject({ lastError: 'already_refunded' });

    const t = await paidOrder();
    await t.transitions.apply('TR', t.order.id as string, 'cancelledBySeller', {
      actor: 'SELLER',
      actorId: SELLER,
    });
    const pending = t.db.paymentCommand.rows[0]!;
    expect(await t.commands.overdue('TR')).toHaveLength(0);
    expect(await t.commands.overdue('TR', new Date(Date.now() + 3 * 60_000))).toEqual([
      { id: pending.id },
    ]);
    t.dev.refund = async () => {
      throw new Error('kuruluş yanıt vermedi');
    };
    await expect(t.commands.execute('TR', pending.id as string)).rejects.toThrow(/yanıt vermedi/);
    await t.commands.markFailed('TR', pending.id as string, 'kuruluş yanıt vermedi');
    expect(t.db.paymentCommand.rows[0]).toMatchObject({ status: 'FAILED', attempts: 1 });
  });
});
