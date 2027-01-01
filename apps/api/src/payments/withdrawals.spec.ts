import { encodeId } from '@argus/types';
import { memoryRouter } from '../../test/memory-db.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { account, ledger } from '../ledger/ledger.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { localDate, startOfLocalDay } from '../orders/deadlines.js';
import { OrderNotifier } from '../orders/order-notifier.service.js';
import { DevPaymentProvider } from './dev-payment.provider.js';
import { PaymentProviders, type SettlementRecord } from './payment.provider.js';
import { PaymentCommandsService } from './payment-commands.service.js';
import { ReconciliationService } from './reconciliation.service.js';
import { WithdrawalsService } from './withdrawals.service.js';

vi.mock('@sentry/nestjs', () => ({ captureMessage: vi.fn() }));

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const SELLER = id(1);
const STAFF = id(9);
const SECRETS = { TR: 'secret-tr-'.padEnd(40, 'x'), BG: 'secret-bg-'.padEnd(40, 'y') };
const BASE = { TR: 'http://tr.localhost:3000', BG: 'http://bg.localhost:3000' };
const KEY = 'withdraw-0001';

const auth = (market: 'TR' | 'BG' = 'TR'): AuthUser => ({
  userId: SELLER,
  publicId: encodeId(market, SELLER),
  market,
  sessionId: id(99),
});

async function setup(market: 'TR' | 'BG' = 'TR') {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const report = vi.fn<() => Promise<readonly SettlementRecord[]>>(async () => []);
  const dev = new DevPaymentProvider(SECRETS, BASE, () => new Date(), report);
  const providers = new PaymentProviders({ TR: dev, BG: dev });
  const queue = { enqueuePayout: vi.fn(async () => undefined) };
  const notifications = {
    notifySafely: vi.fn<NotificationsService['notifySafely']>(async () => undefined),
  };
  const notifier = new OrderNotifier(notifications as never);
  const withdrawals = new WithdrawalsService(databases, queue as never, notifier);
  const commands = new PaymentCommandsService(databases, providers, notifier);
  const reconciliation = new ReconciliationService(databases, providers);
  const db = dbs[market];
  const currency = market === 'TR' ? 'TRY' : 'EUR';
  await db.subMerchant.create({
    data: {
      userId: SELLER,
      provider: 'dev',
      providerRef: 'dev-sm-1',
      status: 'ACTIVE',
      bankAccountId: id(50),
    },
  });
  /** Tamamlanan siparişin satıcıya geçen payı (onay kaydının eşdeğeri). */
  const credit = (amountMinor: bigint, n = 1) =>
    ledger.post(db as never, {
      kind: 'test_credit',
      idempotencyKey: `test:${n}`,
      currency,
      lines: [
        { account: account.escrow, amountMinor: -amountMinor },
        { account: account.sellerAvailable(SELLER), amountMinor },
      ],
    });
  const balance = (ref = account.sellerAvailable(SELLER)) => ledger.balance(db as never, ref);
  return {
    db,
    dev,
    report,
    queue,
    notifications,
    withdrawals,
    commands,
    reconciliation,
    credit,
    balance,
  };
}

describe('Para çekme', () => {
  it('ilk çekim incelemeye düşer, tutar beklemeye alınır, kuyruğa gitmez', async () => {
    const { withdrawals, credit, balance, queue } = await setup();
    await credit(50_000n);
    const view = await withdrawals.request(auth(), KEY, { amountMinor: 20_000 });
    expect(view.status).toBe('REVIEW');
    expect(queue.enqueuePayout).not.toHaveBeenCalled();
    expect(await balance()).toBe(30_000n);
    expect(await balance(account.sellerPayouts(SELLER))).toBe(20_000n);
  });

  it('aynı Idempotency-Key ikinci talep açmaz', async () => {
    const { withdrawals, credit, db } = await setup();
    await credit(50_000n);
    const first = await withdrawals.request(auth(), KEY, { amountMinor: 20_000 });
    const again = await withdrawals.request(auth(), KEY, { amountMinor: 20_000 });
    expect(again.id).toBe(first.id);
    expect(await db.withdrawal.count()).toBe(1);
  });

  it('alt sınır, yetersiz bakiye ve açık talep reddedilir', async () => {
    const { withdrawals, credit } = await setup();
    await credit(50_000n);
    await expect(withdrawals.request(auth(), KEY, { amountMinor: 9_999 })).rejects.toMatchObject({
      key: 'payment.errors.withdrawalTooSmall',
    });
    await expect(
      withdrawals.request(auth(), 'withdraw-0002', { amountMinor: 50_001 }),
    ).rejects.toMatchObject({ key: 'payment.errors.insufficientBalance' });
    await withdrawals.request(auth(), 'withdraw-0003', { amountMinor: 10_000 });
    await expect(
      withdrawals.request(auth(), 'withdraw-0004', { amountMinor: 10_000 }),
    ).rejects.toMatchObject({ key: 'payment.errors.withdrawalOpen' });
  });

  it('banka hesabı olmayan satıcı çekemez', async () => {
    const { withdrawals, credit, db } = await setup();
    await credit(50_000n);
    await db.subMerchant.update({ where: { userId: SELLER }, data: { bankAccountId: null } });
    await expect(withdrawals.request(auth(), KEY, { amountMinor: 20_000 })).rejects.toMatchObject({
      key: 'payment.errors.sellerNotReady',
    });
  });

  it('onaylanan çekim kuruluşa gider, ödenir ve defter dengede kalır', async () => {
    const { withdrawals, commands, credit, balance, queue, db, notifications } = await setup();
    await credit(50_000n);
    const view = await withdrawals.request(auth(), KEY, { amountMinor: 20_000 });
    const approved = await withdrawals.approve('TR', view.id, STAFF);
    expect(approved.status).toBe('PENDING');
    expect(queue.enqueuePayout).toHaveBeenCalledTimes(1);
    const row = await db.withdrawal.findFirstOrThrow({});
    expect(await commands.executePayout('TR', row.id as string)).toBe('DONE');
    expect(await commands.executePayout('TR', row.id as string)).toBe('SKIPPED');
    const paid = await db.withdrawal.findFirstOrThrow({});
    expect(paid.status).toBe('PAID');
    expect(paid.providerRef).toBe(`dev-payout-${row.id as string}`);
    expect(await balance(account.sellerPayouts(SELLER))).toBe(0n);
    expect(await balance(account.payoutsSent)).toBe(20_000n);
    expect(await balance()).toBe(30_000n);
    expect(await ledger.trialBalance(db as never)).toBe(0n);
    // Satıcıya bir kez "gönderildi" bildirimi (tekrar çalışma yeniden bildirmez).
    expect(notifications.notifySafely).toHaveBeenCalledTimes(1);
    expect(notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: SELLER },
      {
        type: 'withdrawalPaid',
        data: { withdrawalId: view.id, amount: { amountMinor: 20_000, currency: 'TRY' } },
      },
    );
  });

  it('ilk ödemeden sonra küçük çekim doğrudan kuyruğa gider', async () => {
    const { withdrawals, commands, credit, queue, db } = await setup();
    await credit(50_000n);
    const first = await withdrawals.request(auth(), KEY, { amountMinor: 10_000 });
    await withdrawals.approve('TR', first.id, STAFF);
    const row = await db.withdrawal.findFirstOrThrow({});
    await commands.executePayout('TR', row.id as string);
    const second = await withdrawals.request(auth(), 'withdraw-0002', { amountMinor: 10_000 });
    expect(second.status).toBe('PENDING');
    expect(queue.enqueuePayout).toHaveBeenCalledTimes(2);
  });

  it('eşiği aşan tutar her zaman incelemeye düşer', async () => {
    const { withdrawals, credit, db } = await setup();
    await credit(5_000_000n);
    await db.withdrawal.create({
      data: {
        userId: SELLER,
        amountMinor: 1n,
        currency: 'TRY',
        status: 'PAID',
        bankAccountId: id(50),
      },
    });
    const view = await withdrawals.request(auth(), KEY, { amountMinor: 2_500_001 });
    expect(view.status).toBe('REVIEW');
  });

  it('reddedilen çekim tutarı çekilebilir bakiyeye döner', async () => {
    const { withdrawals, credit, balance, queue, notifications } = await setup();
    await credit(50_000n);
    const view = await withdrawals.request(auth(), KEY, { amountMinor: 20_000 });
    const rejected = await withdrawals.reject('TR', view.id, STAFF, 'Hesap sahibi uyuşmuyor');
    expect(rejected.status).toBe('REJECTED');
    expect(notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: SELLER },
      expect.objectContaining({ type: 'withdrawalRejected' }),
    );
    expect(queue.enqueuePayout).not.toHaveBeenCalled();
    expect(await balance()).toBe(50_000n);
    expect(await balance(account.sellerPayouts(SELLER))).toBe(0n);
    await expect(withdrawals.approve('TR', view.id, STAFF)).rejects.toMatchObject({
      key: 'payment.errors.invalidTransition',
    });
  });

  it('kuruluş reddederse çekim başarısız olur, tutar geri döner', async () => {
    const { withdrawals, commands, credit, balance, dev, db, notifications } = await setup();
    await credit(50_000n);
    const view = await withdrawals.request(auth(), KEY, { amountMinor: 20_000 });
    await withdrawals.approve('TR', view.id, STAFF);
    vi.spyOn(dev, 'payout').mockResolvedValueOnce({ status: 'FAILED', reason: 'iban kapalı' });
    const row = await db.withdrawal.findFirstOrThrow({});
    expect(await commands.executePayout('TR', row.id as string)).toBe('FAILED');
    const failed = await db.withdrawal.findFirstOrThrow({});
    expect(failed.status).toBe('FAILED');
    expect(failed.lastError).toBe('iban kapalı');
    expect(notifications.notifySafely.mock.calls.map(([, input]) => input.type)).toEqual([
      'withdrawalRejected',
    ]);
    expect(await balance()).toBe(50_000n);
  });

  it('cüzdan: çekilebilir, beklemede, emanette ve kapıda ödeme borcu', async () => {
    const { withdrawals, credit, db } = await setup('BG');
    await credit(5_000n);
    await withdrawals.request(auth('BG'), KEY, { amountMinor: 1_000 });
    await db.order.create({
      data: {
        id: id(70),
        sellerId: SELLER,
        status: 'SHIPPED',
        fulfillment: 'SHIPPING',
        sellerNetMinor: 2_500n,
      } as never,
    });
    await db.order.create({
      data: {
        id: id(71),
        sellerId: SELLER,
        status: 'SHIPPED',
        fulfillment: 'CASH_ON_DELIVERY',
        sellerNetMinor: 9_999n,
      } as never,
    });
    const wallet = await withdrawals.wallet(auth('BG'));
    expect(wallet.available).toEqual({ amountMinor: 4_000, currency: 'EUR' });
    expect(wallet.pending).toEqual({ amountMinor: 1_000, currency: 'EUR' });
    expect(wallet.blocked).toEqual({ amountMinor: 2_500, currency: 'EUR' });
    expect(wallet.debt.amountMinor).toBe(0);
    expect(wallet.minWithdrawal).toEqual({ amountMinor: 1_000, currency: 'EUR' });
    expect(wallet.payoutReady).toBe(true);
    const { items } = await withdrawals.transactions(auth('BG'));
    expect(items.map((i) => i.amount.amountMinor)).toEqual([-1_000, 5_000]);
    expect(items.map((i) => i.title)).toEqual([null, null]);
  });

  it('cüzdan: siparişli hareket ürünün adıyla gelir', async () => {
    const { withdrawals, db } = await setup();
    await db.order.create({
      data: {
        id: id(72),
        sellerId: SELLER,
        listingTitle: 'Deri bot',
        status: 'COMPLETED',
      } as never,
    });
    await ledger.post(db as never, {
      kind: 'escrow_release',
      idempotencyKey: 'test:title',
      currency: 'TRY',
      orderId: id(72),
      lines: [
        { account: account.escrow, amountMinor: -900n },
        { account: account.sellerAvailable(SELLER), amountMinor: 900n },
      ],
    });
    const { items } = await withdrawals.transactions(auth());
    expect(items[0]).toMatchObject({ title: 'Deri bot', orderId: encodeId('TR', id(72)) });
  });

  it('cüzdan: eksi bakiye borç olarak görünür', async () => {
    const { withdrawals, db } = await setup('BG');
    await ledger.post(db as never, {
      kind: 'cod_commission',
      idempotencyKey: 'test:debt',
      currency: 'EUR',
      lines: [
        { account: account.sellerAvailable(SELLER), amountMinor: -300n },
        { account: account.commission, amountMinor: 300n },
      ],
    });
    const wallet = await withdrawals.wallet(auth('BG'));
    expect(wallet.available.amountMinor).toBe(0);
    expect(wallet.debt).toEqual({ amountMinor: 300, currency: 'EUR' });
  });
});

describe('Mutabakat', () => {
  // 10.12.2026 04:00 İstanbul: karşılaştırılan gün 09.12.2026.
  const NOW = new Date('2026-12-10T01:00:00Z');
  const IN_DAY = new Date('2026-12-09T12:00:00Z');

  async function withPayout() {
    const ctx = await setup();
    await ctx.db.withdrawal.create({
      data: {
        id: id(80),
        userId: SELLER,
        amountMinor: 20_000n,
        currency: 'TRY',
        status: 'PAID',
        bankAccountId: id(50),
        providerRef: 'dev-payout-80',
        paidAt: IN_DAY,
      },
    });
    return ctx;
  }

  it('kuruluş raporu kayıtlarla aynıysa fark yok', async () => {
    const { reconciliation, report, db } = await withPayout();
    report.mockResolvedValueOnce([
      { entity: 'payout', reference: 'dev-payout-80', amountMinor: 20_000, currency: 'TRY' },
    ]);
    const result = await reconciliation.run('TR', NOW);
    expect(result).toEqual({ day: '2026-12-09', checked: 1, issues: 0 });
    const run = await db.reconciliationRun.findFirstOrThrow({});
    expect(run.issueCount).toBe(0);
    expect(run.finishedAt).not.toBeNull();
  });

  it('eksik, fazla ve tutarı farklı kayıtlar ayrı ayrı yazılır; yeniden çalışma çoğaltmaz', async () => {
    const { reconciliation, report, db } = await withPayout();
    await db.withdrawal.create({
      data: {
        userId: SELLER,
        amountMinor: 5_000n,
        currency: 'TRY',
        status: 'PAID',
        bankAccountId: id(50),
        providerRef: 'dev-payout-81',
        paidAt: IN_DAY,
      },
    });
    const provider: SettlementRecord[] = [
      { entity: 'payout', reference: 'dev-payout-80', amountMinor: 19_000, currency: 'TRY' },
      { entity: 'charge', reference: 'unknown-charge', amountMinor: 700, currency: 'TRY' },
    ];
    report.mockResolvedValue(provider);
    expect((await reconciliation.run('TR', NOW)).issues).toBe(3);
    expect((await reconciliation.run('TR', NOW)).issues).toBe(3);
    const { items: issues } = await reconciliation.openIssues('TR', 0);
    expect(issues.map((i) => i.kind).sort()).toEqual([
      'AMOUNT_MISMATCH',
      'MISSING_AT_PROVIDER',
      'MISSING_LOCALLY',
    ]);
    expect(issues.find((i) => i.kind === 'AMOUNT_MISMATCH')).toMatchObject({
      expectedMinor: 20_000,
      actualMinor: 19_000,
    });
    expect(await db.reconciliationRun.count()).toBe(1);
  });

  it('gün dışındaki kayıtlar karşılaştırılmaz', async () => {
    const { reconciliation, report } = await withPayout();
    report.mockResolvedValueOnce([]);
    const result = await reconciliation.run('TR', new Date('2026-12-11T01:00:00Z'));
    expect(result).toEqual({ day: '2026-12-10', checked: 0, issues: 0 });
  });
});

describe('Yerel gün', () => {
  it('market saat diliminde günün başlangıcı', () => {
    const at = new Date('2026-12-09T22:30:00Z');
    expect(startOfLocalDay(at, 'Europe/Istanbul').toISOString()).toBe('2026-12-09T21:00:00.000Z');
    expect(localDate(at, 'Europe/Istanbul')).toBe('2026-12-10');
    expect(startOfLocalDay(at, 'Europe/Sofia').toISOString()).toBe('2026-12-09T22:00:00.000Z');
  });

  it('yaz saati geçişinde doğru', () => {
    // Sofya 29.03.2026 03:00'te UTC+3'e geçer; gün başı hâlâ UTC+2.
    const at = new Date('2026-03-29T12:00:00Z');
    expect(startOfLocalDay(at, 'Europe/Sofia').toISOString()).toBe('2026-03-28T22:00:00.000Z');
  });
});
