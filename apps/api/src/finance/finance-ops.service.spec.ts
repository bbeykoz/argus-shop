import { describe, expect, it, vi } from 'vitest';
import { rejection } from '../../test/kyc-helpers.js';
import type { AuthUser } from '../auth/auth.types.js';
import { FINANCE_PAGE_SIZE, FinanceOpsService } from './finance-ops.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const W = id(1);
const C = id(2);
const I = id(3);
const SELLER = id(4);
const BANK = id(5);
const STAFF = id(6);
const NOW = new Date('2026-12-11T12:00:00Z');
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const staff = { userId: STAFF, market: 'TR' } as AuthUser;

function setup(options: { updated?: number; exists?: boolean } = {}) {
  const tx = {
    paymentCommand: {
      updateMany: vi.fn(async () => ({ count: options.updated ?? 1 })),
      findUnique: vi.fn(async () => (options.exists === false ? null : { id: C })),
    },
    reconciliationIssue: {
      updateMany: vi.fn(async () => ({ count: options.updated ?? 1 })),
      findUnique: vi.fn(async () => (options.exists === false ? null : { id: I })),
    },
  };
  const db = {
    withdrawal: {
      findMany: vi.fn(async () => [
        {
          id: W,
          status: 'REVIEW',
          amountMinor: 200_000n,
          feeMinor: 0n,
          currency: 'TRY',
          bankAccountId: BANK,
          attempts: 0,
          lastError: null,
          reviewNote: null,
          createdAt: NOW,
          updatedAt: NOW,
          user: {
            id: SELLER,
            createdAt: new Date(NOW.getTime() - 10 * 86_400_000),
            kycLevel: 2,
            status: 'ACTIVE',
            profile: { displayName: 'Ayşe' },
          },
        },
      ]),
    },
    bankAccount: {
      findMany: vi.fn(async () => [{ id: BANK, country: 'TR', last4: '1326' }]),
    },
    paymentCommand: {
      findMany: vi.fn(async () => [
        {
          id: C,
          orderId: id(7),
          type: 'REFUND',
          status: 'FAILED',
          amountMinor: 50_000n,
          currency: 'TRY',
          attempts: 5,
          lastError: 'timeout',
          createdAt: NOW,
          updatedAt: NOW,
          resolvedAt: null,
          resolutionNote: null,
        },
      ]),
    },
    reconciliationIssue: {
      findMany: vi.fn(async () => [
        {
          id: I,
          kind: 'AMOUNT_MISMATCH',
          entity: 'charge',
          reference: 'ref-1',
          expectedMinor: 1_000n,
          actualMinor: null,
          currency: 'TRY',
          createdAt: NOW,
          resolvedAt: null,
          resolutionNote: null,
          run: { day: new Date('2026-12-10T00:00:00Z') },
        },
      ]),
    },
    $transaction: vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx)),
  };
  const withdrawals = {
    approve: vi.fn(async () => ({
      id: `tr_${W}`,
      status: 'PENDING',
      amount: { amountMinor: 200_000, currency: 'TRY' },
    })),
    reject: vi.fn(async () => ({
      id: `tr_${W}`,
      status: 'REJECTED',
      amount: { amountMinor: 200_000, currency: 'TRY' },
    })),
  };
  const queue = { enqueue: vi.fn(async () => undefined) };
  const audit = { record: vi.fn(async () => undefined) };
  const service = new FinanceOpsService(
    { db: () => db } as never,
    withdrawals as never,
    queue as never,
    audit as never,
  );
  return { service, db, tx, withdrawals, queue, audit };
}

describe('FinanceOpsService çekimler', () => {
  it('kuyruk: satıcı bilgisi ve maskeli IBAN; başarısızlar en yeniden', async () => {
    const { service, db } = setup();
    const result = await service.withdrawalQueue('TR', 'REVIEW', 0, NOW);
    expect(result.items[0]).toMatchObject({
      id: `tr_${W}`,
      amount: { amountMinor: 200_000, currency: 'TRY' },
      iban: 'TR** **** 1326',
      seller: { id: SELLER, displayName: 'Ayşe', accountAgeDays: 10, kycLevel: 2 },
    });
    expect(db.withdrawal.findMany.mock.calls[0]).toMatchObject([
      { where: { status: 'REVIEW' }, orderBy: [{ createdAt: 'asc' }], take: FINANCE_PAGE_SIZE + 1 },
    ]);
    await service.withdrawalQueue('TR', 'FAILED', 1, NOW);
    expect(db.withdrawal.findMany.mock.calls[1]).toMatchObject([
      { orderBy: [{ updatedAt: 'desc' }], skip: FINANCE_PAGE_SIZE },
    ]);
  });

  it('onay ve ret denetlenir; başka marketin kimliği 404', async () => {
    const { service, withdrawals, audit } = setup();
    await service.approveWithdrawal('TR', `tr_${W}`, staff, META);
    await service.rejectWithdrawal('TR', `tr_${W}`, 'Hesap sahibi uyuşmuyor.', staff, META);
    expect(withdrawals.approve).toHaveBeenCalledWith('TR', `tr_${W}`, STAFF);
    expect(withdrawals.reject).toHaveBeenCalledWith(
      'TR',
      `tr_${W}`,
      STAFF,
      'Hesap sahibi uyuşmuyor.',
    );
    expect(audit.record.mock.calls.map((c) => (c as unknown[])[2])).toEqual([
      expect.objectContaining({ action: 'finance.withdrawal_approved', targetId: W }),
      expect.objectContaining({ action: 'finance.withdrawal_rejected', targetId: W }),
    ]);
    const error = await rejection(service.approveWithdrawal('TR', `bg_${W}`, staff, META));
    expect(error.getStatus()).toBe(404);
    expect(withdrawals.approve).toHaveBeenCalledTimes(1);
  });
});

describe('FinanceOpsService kuruluş komutları', () => {
  it('liste: başarısızlar veya elle çözülenler', async () => {
    const { service, db } = setup();
    const failed = await service.commands('TR', 'FAILED', 0);
    expect(failed.items[0]).toMatchObject({
      id: `tr_${C}`,
      orderId: `tr_${id(7)}`,
      type: 'REFUND',
      amount: { amountMinor: 50_000 },
      lastError: 'timeout',
    });
    await service.commands('TR', 'RESOLVED', 0);
    expect(db.paymentCommand.findMany.mock.calls[1]).toMatchObject([
      { where: { status: 'DONE', resolvedAt: { not: null } }, orderBy: [{ resolvedAt: 'desc' }] },
    ]);
  });

  it('yeniden dene: yalnızca başarısız komut bekleyene döner ve kuyruğa girer', async () => {
    const { service, tx, queue, audit } = setup();
    await service.retryCommand('TR', `tr_${C}`, staff, META);
    expect(tx.paymentCommand.updateMany).toHaveBeenCalledWith({
      where: { id: C, status: 'FAILED' },
      data: { status: 'PENDING', attempts: 0, lastError: null },
    });
    expect(queue.enqueue).toHaveBeenCalledWith('TR', C);
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      'TR',
      expect.objectContaining({ action: 'finance.command_retried' }),
    );
  });

  it('elle çözüldü: DONE, not ve görevli; defter hareketi yok', async () => {
    const { service, tx } = setup();
    await service.resolveCommand(
      'TR',
      `tr_${C}`,
      'Kuruluş panelinden iade edildi.',
      staff,
      META,
      NOW,
    );
    expect(tx.paymentCommand.updateMany).toHaveBeenCalledWith({
      where: { id: C, status: 'FAILED' },
      data: {
        status: 'DONE',
        resolvedAt: NOW,
        resolvedById: STAFF,
        resolutionNote: 'Kuruluş panelinden iade edildi.',
      },
    });
  });

  it('durum uygun değilse 409, komut yoksa 404; kuyruğa girmez', async () => {
    const done = setup({ updated: 0 });
    const conflict = await rejection(done.service.retryCommand('TR', `tr_${C}`, staff, META));
    expect([conflict.key, conflict.getStatus()]).toEqual(['payment.errors.invalidTransition', 409]);
    expect(done.queue.enqueue).not.toHaveBeenCalled();
    const missing = setup({ updated: 0, exists: false });
    const error = await rejection(
      missing.service.resolveCommand('TR', `tr_${C}`, 'not', staff, META),
    );
    expect(error.getStatus()).toBe(404);
  });
});

describe('FinanceOpsService mutabakat', () => {
  it('açık ve çözülen farklar', async () => {
    const { service, db } = setup();
    const open = await service.issues('TR', 'open', 0);
    expect(open.items[0]).toMatchObject({
      id: `tr_${I}`,
      day: '2026-12-10',
      expected: { amountMinor: 1_000, currency: 'TRY' },
      actual: null,
    });
    await service.issues('TR', 'resolved', 0);
    expect(db.reconciliationIssue.findMany.mock.calls[1]).toMatchObject([
      { where: { resolvedAt: { not: null } }, orderBy: [{ resolvedAt: 'desc' }] },
    ]);
  });

  it('çözüldü işareti yalnızca açık farka; yoksa 404, çözülmüşse 409', async () => {
    const { service, tx, audit } = setup();
    await service.resolveIssue(
      'TR',
      `tr_${I}`,
      'Kuruluş raporu ertesi gün düzeldi.',
      staff,
      META,
      NOW,
    );
    expect(tx.reconciliationIssue.updateMany).toHaveBeenCalledWith({
      where: { id: I, resolvedAt: null },
      data: {
        resolvedAt: NOW,
        resolvedById: STAFF,
        resolutionNote: 'Kuruluş raporu ertesi gün düzeldi.',
      },
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      'TR',
      expect.objectContaining({ action: 'finance.reconciliation_resolved' }),
    );
    const resolved = setup({ updated: 0 });
    expect(
      (
        await rejection(resolved.service.resolveIssue('TR', `tr_${I}`, 'x', staff, META))
      ).getStatus(),
    ).toBe(409);
    const missing = setup({ updated: 0, exists: false });
    expect(
      (
        await rejection(missing.service.resolveIssue('TR', `tr_${I}`, 'x', staff, META))
      ).getStatus(),
    ).toBe(404);
  });
});
