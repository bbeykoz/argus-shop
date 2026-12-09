import { randomUUID } from 'node:crypto';
import { account, ledger } from '../src/ledger/ledger.js';
import { OrderTransitions } from '../src/orders/order-transitions.service.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 5a (ADR-0030): defter bütünlüğü veritabanında da korunur (dengesiz kayıt COMMIT'te,
 * değiştirme ve silme anında reddedilir); sipariş geçişleri gerçek PostgreSQL üzerinde.
 */
let h: Harness;

beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

const db = () => h.databases.db('TR');

describe('defter tetikleyicileri', () => {
  it('dengesiz kayıt işlem sonunda reddedilir; değiştirme ve silme yasak', async () => {
    await ledger.post(db(), {
      kind: 'test',
      idempotencyKey: 'balanced',
      currency: 'TRY',
      lines: [
        { account: account.buyerPayments, amountMinor: -500n },
        { account: account.escrow, amountMinor: 500n },
      ],
    });
    const escrow = await db().ledgerAccount.findUniqueOrThrow({ where: { code: 'escrow' } });

    // Servisi atlayan dengesiz yazım: veritabanı işlemi geri alır.
    await expect(
      db().$transaction(async (tx) => {
        const entry = await tx.journalEntry.create({
          data: { kind: 'test', idempotencyKey: 'unbalanced' },
        });
        await tx.posting.create({
          data: { entryId: entry.id, accountId: escrow.id, amountMinor: 1n, currency: 'TRY' },
        });
      }),
    ).rejects.toThrow(/dengesiz/);
    expect(await db().journalEntry.count({ where: { idempotencyKey: 'unbalanced' } })).toBe(0);

    await expect(
      db().posting.updateMany({ where: { accountId: escrow.id }, data: { amountMinor: 1n } }),
    ).rejects.toThrow(/değiştirilemez/);
    await expect(db().journalEntry.deleteMany({})).rejects.toThrow(/değiştirilemez/);

    // Para birimi hesabınkiyle aynı olmalı.
    await expect(
      db().$transaction(async (tx) => {
        const entry = await tx.journalEntry.create({
          data: { kind: 'test', idempotencyKey: 'currency' },
        });
        await tx.posting.createMany({
          data: [
            { entryId: entry.id, accountId: escrow.id, amountMinor: 1n, currency: 'EUR' },
            { entryId: entry.id, accountId: escrow.id, amountMinor: -1n, currency: 'EUR' },
          ],
        });
      }),
    ).rejects.toThrow(/para birimi/);
    expect(await ledger.trialBalance(db())).toBe(0n);
  });
});

describe('sipariş geçişleri', () => {
  it('ödeme → kargo → teslim → otomatik onay; eş zamanlı iki ödeme bildirimi tek kayıt', async () => {
    const order = await db().order.create({
      data: {
        listingId: randomUUID(),
        listingTitle: 'Siyah deri bot',
        sellerId: randomUUID(),
        buyerId: randomUUID(),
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
    const transitions = h.app.get(OrderTransitions);
    const results = await Promise.allSettled([
      transitions.apply('TR', order.id, 'paid', { actor: 'PROVIDER' }),
      transitions.apply('TR', order.id, 'paid', { actor: 'PROVIDER' }),
    ]);
    // Biri uygular; diğeri ya tekrar olarak döner ya da sürüm çakışmasıyla 409 alır.
    expect(results.filter((r) => r.status === 'fulfilled' && !r.value.replayed)).toHaveLength(1);
    expect(await db().journalEntry.count()).toBe(1);

    await transitions.apply('TR', order.id, 'shipped', {
      actor: 'SELLER',
      actorId: order.sellerId,
    });
    const delivered = await transitions.apply('TR', order.id, 'delivered', { actor: 'PROVIDER' });
    await transitions.apply('TR', order.id, 'autoApproved', {
      actor: 'SYSTEM',
      now: delivered.order.approveDeadline!,
    });
    expect(await ledger.balance(db(), account.sellerAvailable(order.sellerId))).toBe(237_500n);
    expect(await ledger.balance(db(), account.escrow)).toBe(0n);
    expect(await ledger.trialBalance(db())).toBe(0n);
    expect(await db().orderEvent.count({ where: { orderId: order.id } })).toBe(4);
  });
});
