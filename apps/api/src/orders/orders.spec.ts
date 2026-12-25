import { getMarketConfig } from '@argus/config';
import { rejection } from '../../test/kyc-helpers.js';
import { memoryRouter } from '../../test/memory-db.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { account, accountCode, ledger, LedgerError } from '../ledger/ledger.js';
import { addBusinessDays } from './deadlines.js';
import { idempotent, requestHash } from './idempotency.js';
import { splitSettlement } from './order-machine.js';
import { OrderTransitions } from './order-transitions.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const SELLER = id(1);
const BUYER = id(2);
const OTHER = id(3);
const HOUR = 3_600_000;
// Çarşamba 10:00 İstanbul (07:00 UTC).
const WED = new Date('2026-12-09T07:00:00Z');

async function setup(overrides: Record<string, unknown> = {}) {
  const { dbs, router } = memoryRouter();
  const transitions = new OrderTransitions(
    router as unknown as DatabaseRouter,
    { enqueue: vi.fn(async () => undefined) } as never,
    { transition: vi.fn(async () => undefined), riskHeld: vi.fn(async () => undefined) } as never,
  );
  const db = dbs.TR;
  // 2.500,00 ₺ ürün + 99,90 ₺ kargo (alıcıdan); %5 komisyon.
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
      paymentDeadline: new Date(WED.getTime() + 30 * 60_000),
      ...overrides,
    },
  });
  const apply = (
    event: Parameters<OrderTransitions['apply']>[2],
    actor: string,
    now = WED,
    actorId?: string,
  ) =>
    transitions.apply('TR', order.id as string, event, {
      actor: actor as 'BUYER',
      actorId: actorId ?? (actor === 'BUYER' ? BUYER : actor === 'SELLER' ? SELLER : undefined),
      now,
      meta: { ip: '127.0.0.1', userAgent: 'vitest' },
    });
  const balance = (ref: Parameters<typeof ledger.balance>[1]) => ledger.balance(db as never, ref);
  return { db, order, apply, balance, transitions };
}

describe('addBusinessDays', () => {
  it('hafta sonunu atlar, saati korur', () => {
    expect(addBusinessDays(WED, 2, 'Europe/Istanbul')).toEqual(new Date('2026-12-11T07:00:00Z'));
    // Cuma + 2 iş günü = salı.
    const friday = new Date('2026-12-11T07:00:00Z');
    expect(addBusinessDays(friday, 2, 'Europe/Istanbul')).toEqual(new Date('2026-12-15T07:00:00Z'));
    // İstanbul'da cumartesi 00:30, UTC'de hâlâ cuma: market saati esas, pazartesi 00:30'a gider.
    const saturday = new Date('2026-12-11T21:30:00Z');
    expect(addBusinessDays(saturday, 1, 'Europe/Istanbul')).toEqual(
      new Date('2026-12-13T21:30:00Z'),
    );
  });
  it('resmî tatili atlar (market saatine göre gün)', () => {
    // Çarşamba + 2 iş günü; perşembe tatil: cuma yerine pazartesi.
    expect(addBusinessDays(WED, 2, 'Europe/Istanbul', ['2026-12-10'])).toEqual(
      new Date('2026-12-14T07:00:00Z'),
    );
    // Sofya'da perşembe 00:30 (UTC'de çarşamba); cuma tatil, gün yerel saate göre: pazartesi.
    const thursday = new Date('2026-12-09T22:30:00Z');
    expect(addBusinessDays(thursday, 1, 'Europe/Sofia', ['2026-12-11'])).toEqual(
      new Date('2026-12-13T22:30:00Z'),
    );
  });
});

describe('ledger', () => {
  it('dengeli kayıt; aynı anahtar ikinci kez yazılmaz; bakiye toplamdır', async () => {
    const entry = {
      kind: 'test',
      idempotencyKey: 'k1',
      currency: 'TRY',
      lines: [
        { account: account.buyerPayments, amountMinor: -1_000n },
        { account: account.escrow, amountMinor: 1_000n },
      ],
    };
    const tx = memoryRouter().dbs.TR as never;
    expect(await ledger.post(tx, entry)).toBe(true);
    expect(await ledger.post(tx, entry)).toBe(false);
    expect(await ledger.balance(tx, account.escrow)).toBe(1_000n);
    expect(await ledger.balance(tx, account.refunds)).toBe(0n);
    expect(await ledger.trialBalance(tx)).toBe(0n);
  });

  it('dengesiz, tek satırlı, para birimi karışık kayıt reddedilir', async () => {
    const tx = memoryRouter().dbs.TR as never;
    const line = (amountMinor: bigint) => ({ account: account.escrow, amountMinor });
    await expect(
      ledger.post(tx, {
        kind: 't',
        idempotencyKey: 'a',
        currency: 'TRY',
        lines: [line(5n), { account: account.refunds, amountMinor: -4n }],
      }),
    ).rejects.toThrow(LedgerError);
    await expect(
      ledger.post(tx, {
        kind: 't',
        idempotencyKey: 'b',
        currency: 'TRY',
        lines: [line(0n), line(0n)],
      }),
    ).rejects.toThrow(LedgerError);
    await ledger.post(tx, {
      kind: 't',
      idempotencyKey: 'c',
      currency: 'TRY',
      lines: [line(5n), { account: account.refunds, amountMinor: -5n }],
    });
    await expect(
      ledger.post(tx, {
        kind: 't',
        idempotencyKey: 'd',
        currency: 'EUR',
        lines: [line(5n), { account: account.refunds, amountMinor: -5n }],
      }),
    ).rejects.toThrow(/hesap TRY, kayıt EUR/);
  });

  it('hesap kodları', () => {
    expect(accountCode(account.escrow)).toBe('escrow');
    expect(accountCode(account.sellerAvailable(SELLER))).toBe(`seller_available:${SELLER}`);
    expect(() => accountCode({ type: 'SELLER_AVAILABLE' })).toThrow(RangeError);
    expect(() => accountCode({ type: 'ESCROW', userId: SELLER })).toThrow(RangeError);
  });
});

describe('OrderTransitions: kargolu sipariş', () => {
  it('ödeme → kargo → teslim → onay; süreler, defter ve olay kaydı', async () => {
    const s = await setup();
    const paid = (await s.apply('paid', 'PROVIDER')).order;
    const timers = getMarketConfig('TR').payments.timers;
    // Çarşamba + 2 iş günü (cuma) + 24 saat = cumartesi; otomatik iade 2 gün sonra.
    const shipDeadline = new Date('2026-12-12T07:00:00Z');
    expect(paid).toMatchObject({ status: 'PAID', paidAt: WED, shipDeadline, version: 1 });
    expect(paid.autoRefundAt).toEqual(
      new Date(shipDeadline.getTime() + timers.autoRefundDays * 24 * HOUR),
    );
    expect(await s.balance(account.escrow)).toBe(259_990n);

    await s.apply('shipped', 'SELLER');
    const deliveredAt = new Date(WED.getTime() + 48 * HOUR);
    const delivered = (await s.apply('delivered', 'PROVIDER', deliveredAt)).order;
    expect(delivered.approveDeadline).toEqual(
      new Date(deliveredAt.getTime() + timers.approveHours.physical * HOUR),
    );
    const done = (await s.apply('approved', 'BUYER', new Date(deliveredAt.getTime() + HOUR))).order;
    expect(done.status).toBe('COMPLETED');

    expect(await s.balance(account.escrow)).toBe(0n);
    expect(await s.balance(account.sellerAvailable(SELLER))).toBe(237_500n);
    expect(await s.balance(account.commission)).toBe(12_500n);
    expect(await s.balance(account.shipping)).toBe(9_990n);
    expect(await s.balance(account.buyerPayments)).toBe(-259_990n);
    expect(await ledger.trialBalance(s.db as never)).toBe(0n);
    expect(s.db.orderEvent.rows.map((e) => [e.event, e.from, e.to, e.actor])).toEqual([
      ['paid', 'PENDING_PAYMENT', 'PAID', 'PROVIDER'],
      ['shipped', 'PAID', 'SHIPPED', 'SELLER'],
      ['delivered', 'SHIPPED', 'DELIVERED', 'PROVIDER'],
      ['approved', 'DELIVERED', 'COMPLETED', 'BUYER'],
    ]);
    expect(s.db.orderEvent.rows[1]).toMatchObject({ actorId: SELLER, ip: '127.0.0.1' });
  });

  it('aynı olay ikinci kez: değişiklik yok, tek defter kaydı', async () => {
    const s = await setup();
    await s.apply('paid', 'PROVIDER');
    const again = await s.apply('paid', 'PROVIDER', new Date(WED.getTime() + HOUR));
    expect(again.replayed).toBe(true);
    expect(again.order.paidAt).toEqual(WED);
    expect(s.db.journalEntry.rows).toHaveLength(1);
    expect(s.db.orderEvent.rows).toHaveLength(1);
  });

  it('geçersiz geçiş, yanlış rol, taraf olmayan kullanıcı', async () => {
    const s = await setup();
    expect((await rejection(s.apply('shipped', 'SELLER'))).key).toBe(
      'payment.errors.invalidTransition',
    );
    expect((await rejection(s.apply('paid', 'BUYER'))).key).toBe(
      'payment.errors.invalidTransition',
    );
    await s.apply('paid', 'PROVIDER');
    expect((await rejection(s.apply('shipped', 'SELLER', WED, OTHER))).key).toBe(
      'payment.errors.orderNotFound',
    );
    expect((await rejection(s.apply('approved', 'BUYER'))).key).toBe(
      'payment.errors.invalidTransition',
    );
    expect((await rejection(s.apply('handedOver', 'BUYER'))).key).toBe(
      'payment.errors.invalidTransition',
    );
    const missing = s.transitions.apply('TR', id(99), 'paid', { actor: 'PROVIDER' });
    expect((await rejection(missing)).getStatus()).toBe(404);
  });

  it('kargolanmazsa: alıcı süre dolunca iptal eder, sonra sistem iade eder', async () => {
    const s = await setup();
    const paid = (await s.apply('paid', 'PROVIDER')).order;
    expect((await rejection(s.apply('cancelledByBuyer', 'BUYER'))).key).toBe(
      'payment.errors.notYet',
    );
    expect((await rejection(s.apply('autoRefunded', 'SYSTEM', paid.shipDeadline!))).key).toBe(
      'payment.errors.notYet',
    );
    const refunded = (await s.apply('cancelledByBuyer', 'BUYER', paid.shipDeadline!)).order;
    expect(refunded).toMatchObject({ status: 'REFUNDED', cancelledAt: paid.shipDeadline });
    expect(await s.balance(account.escrow)).toBe(0n);
    expect(await s.balance(account.refunds)).toBe(259_990n);
    expect(await s.balance(account.sellerAvailable(SELLER))).toBe(0n);
  });

  it('otomatik iade ve otomatik onay süreleri', async () => {
    const s = await setup();
    const paid = (await s.apply('paid', 'PROVIDER')).order;
    expect((await s.apply('autoRefunded', 'SYSTEM', paid.autoRefundAt!)).order.status).toBe(
      'REFUNDED',
    );

    const t = await setup();
    await t.apply('paid', 'PROVIDER');
    await t.apply('shipped', 'SELLER');
    const delivered = (await t.apply('delivered', 'SYSTEM')).order;
    expect((await rejection(t.apply('autoApproved', 'SYSTEM'))).key).toBe('payment.errors.notYet');
    expect((await t.apply('autoApproved', 'SYSTEM', delivered.approveDeadline!)).order.status).toBe(
      'COMPLETED',
    );
  });

  it('sorun bildirimi onay süresi içinde; sonra geç', async () => {
    const s = await setup();
    await s.apply('paid', 'PROVIDER');
    await s.apply('shipped', 'SELLER');
    const delivered = (await s.apply('delivered', 'SYSTEM')).order;
    expect(
      (await rejection(s.apply('issueReported', 'BUYER', delivered.approveDeadline!))).key,
    ).toBe('payment.errors.tooLate');
    expect((await s.apply('issueReported', 'BUYER')).order.status).toBe('REFUND_REQUESTED');
    expect(s.db.journalEntry.rows).toHaveLength(1);
  });

  it('ürün gelmedi: kargolamadan 7 gün sonra; itiraz hakeme, tam iade emanetten', async () => {
    const s = await setup();
    await s.apply('paid', 'PROVIDER');
    const shipped = (await s.apply('shipped', 'SELLER')).order;
    expect(shipped.notArrivedAt).toEqual(new Date(WED.getTime() + 7 * 24 * HOUR));
    const at = (days: number) => new Date(WED.getTime() + days * 24 * HOUR);
    expect((await rejection(s.apply('issueReported', 'BUYER', at(6)))).key).toBe(
      'payment.errors.notYet',
    );
    expect((await s.apply('issueReported', 'BUYER', at(7))).order.status).toBe('REFUND_REQUESTED');
    // Alıcı itirazı kendi başına hakeme taşıyamaz; satıcı taşır.
    expect((await rejection(s.apply('disputeEscalated', 'BUYER', at(7)))).key).toBe(
      'payment.errors.invalidTransition',
    );
    expect((await s.apply('disputeEscalated', 'SELLER', at(7))).order.status).toBe('DISPUTED');
    const refunded = (await s.apply('disputeRefunded', 'STAFF', at(8))).order;
    expect(refunded.status).toBe('REFUNDED');
    expect(await s.balance(account.escrow)).toBe(0n);
    expect(await s.balance(account.refunds)).toBe(259_990n);
    expect(await s.balance(account.sellerAvailable(SELLER))).toBe(0n);
  });

  it('alıcı talebi geri çekerse sipariş onaylanır, para satıcıya', async () => {
    const s = await setup();
    await s.apply('paid', 'PROVIDER');
    await s.apply('shipped', 'SELLER');
    await s.apply('delivered', 'SYSTEM');
    await s.apply('issueReported', 'BUYER');
    expect((await rejection(s.apply('disputeWithdrawn', 'SELLER'))).key).toBe(
      'payment.errors.invalidTransition',
    );
    const completed = (await s.apply('disputeWithdrawn', 'BUYER')).order;
    expect(completed.status).toBe('COMPLETED');
    expect(await s.balance(account.escrow)).toBe(0n);
    expect(await s.balance(account.sellerAvailable(SELLER))).toBe(237_500n);
  });

  it('iade süresinde kargolanmazsa sistem satıcı lehine kapatır (alıcı veya satıcı kapatamaz)', async () => {
    const s = await setup();
    await s.apply('paid', 'PROVIDER');
    await s.apply('shipped', 'SELLER');
    await s.apply('delivered', 'SYSTEM');
    await s.apply('issueReported', 'BUYER');
    for (const actor of ['BUYER', 'SELLER'] as const) {
      expect((await rejection(s.apply('returnExpired', actor))).key).toBe(
        'payment.errors.invalidTransition',
      );
    }
    const completed = (await s.apply('returnExpired', 'SYSTEM')).order;
    expect(completed.status).toBe('COMPLETED');
    expect(await s.balance(account.escrow)).toBe(0n);
    expect(await s.balance(account.sellerAvailable(SELLER))).toBe(237_500n);
  });

  it('hakem kısmi iade: emanet bölüşümle dağılır, bölüşümsüz geçiş reddedilir', async () => {
    const s = await setup();
    await s.apply('paid', 'PROVIDER');
    await s.apply('shipped', 'SELLER');
    await s.apply('delivered', 'SYSTEM');
    await s.apply('issueReported', 'BUYER');
    await s.apply('disputeEscalated', 'SELLER');
    expect((await rejection(s.apply('disputeSettled', 'STAFF'))).key).toBe(
      'dispute.errors.invalidSettlement',
    );
    const done = await s.transitions.apply('TR', s.order.id as string, 'disputeSettled', {
      actor: 'STAFF',
      now: WED,
      settlement: { refundMinor: 100_000n, buyerShippingMinor: 9_990n },
    });
    expect(done.order.status).toBe('COMPLETED');
    expect(await s.balance(account.escrow)).toBe(0n);
    // Alıcıya 100.000 − iade kargosu 9.990; kalan 159.990'dan önce gidiş kargosu 9.990,
    // komisyon kalan 150.000'e oranla: 12.500 × 150.000 / 250.000 = 7.500.
    expect(await s.balance(account.refunds)).toBe(90_010n);
    expect(await s.balance(account.shipping)).toBe(19_980n);
    expect(await s.balance(account.commission)).toBe(7_500n);
    expect(await s.balance(account.sellerAvailable(SELLER))).toBe(142_500n);
  });

  it('hakem satıcı lehine: sipariş onaylanır; hesap geri alma kararı yalnızca bekleyen kazançta', async () => {
    const s = await setup();
    await s.apply('paid', 'PROVIDER');
    await s.apply('shipped', 'SELLER');
    await s.apply('delivered', 'SYSTEM');
    await s.apply('issueReported', 'BUYER');
    await s.apply('disputeEscalated', 'SYSTEM');
    expect((await rejection(s.apply('disputeRejected', 'SELLER'))).key).toBe(
      'payment.errors.invalidTransition',
    );
    expect((await s.apply('disputeRejected', 'STAFF')).order.status).toBe('COMPLETED');
    expect(await s.balance(account.sellerAvailable(SELLER))).toBe(237_500n);
    // Kargolu siparişte hesap geri alma geçişleri yok.
    expect((await rejection(s.apply('recoveryRefunded', 'STAFF'))).key).toBe(
      'payment.errors.invalidTransition',
    );
  });

  it('dolandırıcılık incelemesi: tamamlanınca kazanç bekler, ret yalnızca görevli ve bekleyen kazançta', async () => {
    const s = await setup({ riskHoldAt: WED, riskReviewedAt: null });
    await s.apply('paid', 'PROVIDER');
    expect((await rejection(s.apply('riskRejected', 'BUYER', WED, BUYER))).key).toBe(
      'payment.errors.invalidTransition',
    );
    await s.apply('shipped', 'SELLER');
    await s.apply('delivered', 'SYSTEM');
    const done = await s.apply('approved', 'BUYER', WED, BUYER);
    expect(done.order.status).toBe('COMPLETED');
    expect(done.order.payoutReleaseAt).toEqual(WED);
    expect(await s.balance(account.escrow)).toBe(259_990n);
    expect(await s.balance(account.sellerAvailable(SELLER))).toBe(0n);
    const rejected = await s.apply('riskRejected', 'STAFF');
    expect(rejected.order.status).toBe('REFUNDED');
    expect(await s.balance(account.escrow)).toBe(0n);
    expect(await s.balance(account.refunds)).toBe(259_990n);
  });

  it('dolandırıcılık reddi dağıtılmış kazançta uygulanmaz', async () => {
    const s = await setup();
    await s.apply('paid', 'PROVIDER');
    await s.apply('shipped', 'SELLER');
    await s.apply('delivered', 'SYSTEM');
    await s.apply('approved', 'BUYER', WED, BUYER);
    expect(await s.balance(account.sellerAvailable(SELLER))).toBe(237_500n);
    expect((await rejection(s.apply('riskRejected', 'STAFF'))).key).toBe(
      'payment.errors.invalidTransition',
    );
  });

  it('kapıda ödeme ve elden teslimde uyuşmazlık açılmaz (para emanette değil)', async () => {
    const s = await setup({ fulfillment: 'CASH_ON_DELIVERY', status: 'AWAITING_SHIPMENT' });
    await s.apply('shipped', 'SELLER');
    expect(
      (await rejection(s.apply('issueReported', 'BUYER', new Date(WED.getTime() + 30 * 24 * HOUR))))
        .key,
    ).toBe('payment.errors.invalidTransition');
  });

  it('ödeme süresi dolunca sipariş düşer; para hareketi yok', async () => {
    const s = await setup();
    expect((await rejection(s.apply('paymentExpired', 'SYSTEM'))).key).toBe(
      'payment.errors.notYet',
    );
    const expired = await s.apply('paymentExpired', 'SYSTEM', new Date(WED.getTime() + HOUR));
    expect(expired.order.status).toBe('CANCELLED');
    expect(s.db.journalEntry.rows).toHaveLength(0);
  });

  it('alıcı ödemeden vazgeçer: süre beklenmez, para hareketi yok; ödendikten sonra olmaz', async () => {
    const s = await setup();
    expect((await rejection(s.apply('paymentAbandoned', 'SELLER'))).key).toBe(
      'payment.errors.invalidTransition',
    );
    const { order } = await s.apply('paymentAbandoned', 'BUYER');
    expect(order.status).toBe('CANCELLED');
    expect(order.cancelledAt).not.toBeNull();
    expect(s.db.journalEntry.rows).toHaveLength(0);
    const paid = await setup();
    await paid.apply('paid', 'PROVIDER');
    expect((await rejection(paid.apply('paymentAbandoned', 'BUYER'))).key).toBe(
      'payment.errors.invalidTransition',
    );
  });

  it('eş zamanlı değişiklik: sürüm tutmazsa 409', async () => {
    const s = await setup();
    const original = s.db.order.updateMany;
    s.db.order.updateMany = async () => ({ count: 0 });
    expect((await rejection(s.apply('paid', 'PROVIDER'))).key).toBe('payment.errors.conflict');
    s.db.order.updateMany = original;
    expect(s.db.journalEntry.rows).toHaveLength(0);
  });
});

describe('OrderTransitions: elden teslim', () => {
  it('ödeme sonrası teslim süresi yok; alıcı teslimi onaylar, satıcı bakiyesi', async () => {
    const s = await setup({
      fulfillment: 'PICKUP',
      shippingMinor: 0n,
      buyerTotalMinor: 250_000n,
    });
    const paid = (await s.apply('paid', 'PROVIDER')).order;
    expect(paid.shipDeadline).toBeNull();
    expect((await rejection(s.apply('shipped', 'SELLER'))).key).toBe(
      'payment.errors.invalidTransition',
    );
    await s.apply('handedOver', 'BUYER');
    expect(await s.balance(account.sellerAvailable(SELLER))).toBe(237_500n);
    expect(await s.balance(account.shipping)).toBe(0n);
  });

  it('alıcı teslimden önce iptal edebilir; satıcı da iptal edebilir', async () => {
    const s = await setup({ fulfillment: 'PICKUP', shippingMinor: 0n, buyerTotalMinor: 250_000n });
    await s.apply('paid', 'PROVIDER');
    expect((await s.apply('cancelledByBuyer', 'BUYER')).order.status).toBe('REFUNDED');
    const t = await setup();
    await t.apply('paid', 'PROVIDER');
    expect((await t.apply('cancelledBySeller', 'SELLER')).order.status).toBe('REFUNDED');
  });
});

describe('idempotent', () => {
  it('aynı anahtar: ilk yanıt; farklı gövde 422; iş hata verirse tekrar denenebilir', async () => {
    const db = memoryRouter().dbs.TR as never;
    let calls = 0;
    const work = async () => ({ n: ++calls });
    const hash = requestHash({ b: 1, a: [2, { d: 1, c: 2 }] });
    expect(hash).toBe(requestHash({ a: [2, { c: 2, d: 1 }], b: 1 }));
    expect(await idempotent(db, 'checkout', 'k', hash, work)).toEqual({ n: 1 });
    expect(await idempotent(db, 'checkout', 'k', hash, work)).toEqual({ n: 1 });
    expect(calls).toBe(1);
    expect(
      (await rejection(idempotent(db, 'checkout', 'k', requestHash({}), work))).getStatus(),
    ).toBe(422);
    await expect(
      idempotent(db, 'checkout', 'x', hash, async () => {
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await idempotent(db, 'checkout', 'x', hash, work)).toEqual({ n: 2 });
  });
});

describe('splitSettlement (kısmi iade bölüşümü, ADR-0046)', () => {
  // 1.000,00 toplam: 930 ürün + 20 hizmet bedeli + 50 kargo; satıcı komisyonu 50.
  const order = {
    id: 'o',
    buyerTotalMinor: 100_000n,
    shippingMinor: 5_000n,
    sellerCommissionMinor: 5_000n,
    buyerServiceFeeMinor: 2_000n,
  } as Parameters<typeof splitSettlement>[0];

  it('kargo önce, komisyon kalana oranla; toplam korunur', () => {
    const split = splitSettlement(order, { refundMinor: 30_000n, buyerShippingMinor: 0n })!;
    // Kalan 70.000 − kargo 5.000 = 65.000; ücretler 7.000 × 65.000 / 95.000 = 4.789,47 → 4.789.
    expect(split).toEqual({
      buyer: 30_000n,
      shipping: 5_000n,
      commission: 4_789n,
      seller: 60_211n,
    });
    expect(split.buyer + split.shipping + split.commission + split.seller).toBe(100_000n);
  });

  it('iade kargo bedeli alıcının iadesinden düşer, kargo hesabına gider', () => {
    expect(splitSettlement(order, { refundMinor: 30_000n, buyerShippingMinor: 3_000n })).toEqual({
      buyer: 27_000n,
      shipping: 8_000n,
      commission: 4_789n,
      seller: 60_211n,
    });
    // İade tam kargo bedeli kadar: alıcıya bir şey kalmaz (satıcı haklı, kargo alıcıdan).
    expect(splitSettlement(order, { refundMinor: 3_000n, buyerShippingMinor: 3_000n })?.buyer).toBe(
      0n,
    );
  });

  it('geçersiz kararlar', () => {
    expect(splitSettlement(order, { refundMinor: 0n, buyerShippingMinor: 0n })).toBeNull();
    expect(splitSettlement(order, { refundMinor: 2_000n, buyerShippingMinor: 3_000n })).toBeNull();
    // Kalan gidiş kargosunu karşılamalı.
    expect(splitSettlement(order, { refundMinor: 95_001n, buyerShippingMinor: 0n })).toBeNull();
    expect(splitSettlement(order, { refundMinor: 95_000n, buyerShippingMinor: 0n })).toEqual({
      buyer: 95_000n,
      shipping: 5_000n,
      commission: 0n,
      seller: 0n,
    });
  });
});
