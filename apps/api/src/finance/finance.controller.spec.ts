import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import { STAFF_ROLE } from '../staff/staff.guard.js';
import type { FinanceDashboardService } from './finance-dashboard.service.js';
import type { FinanceOpsService } from './finance-ops.service.js';
import {
  FinanceController,
  financeNoteSchema,
  withdrawalRejectSchema,
} from './finance.controller.js';

const user = { userId: 'u', market: 'TR' } as AuthUser;
const meta = { ip: '127.0.0.1', userAgent: 'vitest' };

describe('finans uçları', () => {
  it('FINANCE ister; sorguları süzüp servise iletir', async () => {
    expect(Reflect.getMetadata(STAFF_ROLE, FinanceController)).toEqual(['FINANCE']);
    const dashboard = { overview: vi.fn() };
    const ops = {
      withdrawalQueue: vi.fn(),
      approveWithdrawal: vi.fn(),
      rejectWithdrawal: vi.fn(),
      commands: vi.fn(),
      retryCommand: vi.fn(),
      resolveCommand: vi.fn(),
      issues: vi.fn(),
      resolveIssue: vi.fn(),
    };
    const c = new FinanceController(
      dashboard as unknown as FinanceDashboardService,
      ops as unknown as FinanceOpsService,
    );
    await c.overview('bg', '2026-12-01', ['x']);
    expect(dashboard.overview).toHaveBeenCalledWith('BG', { from: '2026-12-01', to: undefined });

    await c.withdrawals('tr', 'FAILED', '2');
    await c.withdrawals('tr', 'PAID', '-1');
    expect(ops.withdrawalQueue.mock.calls).toEqual([
      ['TR', 'FAILED', 2],
      ['TR', 'REVIEW', 0],
    ]);
    await c.approve('tr', 'tr_1', user, meta);
    await c.reject('tr', 'tr_1', { note: 'Hesap sahibi uyuşmuyor.' }, user, meta);
    expect(ops.rejectWithdrawal).toHaveBeenCalledWith(
      'TR',
      'tr_1',
      'Hesap sahibi uyuşmuyor.',
      user,
      meta,
    );

    await c.commands('tr', 'RESOLVED', undefined);
    await c.commands('tr', 'x', undefined);
    expect(ops.commands.mock.calls).toEqual([
      ['TR', 'RESOLVED', 0],
      ['TR', 'FAILED', 0],
    ]);
    await c.retry('tr', 'tr_2', user, meta);
    await c.resolveCommand('tr', 'tr_2', { note: 'Panelden iade edildi.' }, user, meta);
    expect(ops.retryCommand).toHaveBeenCalledWith('TR', 'tr_2', user, meta);
    expect(ops.resolveCommand).toHaveBeenCalledWith(
      'TR',
      'tr_2',
      'Panelden iade edildi.',
      user,
      meta,
    );

    await c.issues('tr', 'resolved', '1');
    await c.issues('tr', undefined, undefined);
    expect(ops.issues.mock.calls).toEqual([
      ['TR', 'resolved', 1],
      ['TR', 'open', 0],
    ]);
    await c.resolveIssue('tr', 'tr_3', { note: 'Rapor ertesi gün düzeldi.' }, user, meta);
    expect(ops.resolveIssue).toHaveBeenCalledWith(
      'TR',
      'tr_3',
      'Rapor ertesi gün düzeldi.',
      user,
      meta,
    );
    expect(ops.approveWithdrawal).toHaveBeenCalledWith('TR', 'tr_1', user, meta);
  });

  it('notlar en az 10 karakter', () => {
    expect(withdrawalRejectSchema.safeParse({ note: 'kısa' }).success).toBe(false);
    expect(financeNoteSchema.safeParse({ note: 'Yeterince uzun not.' }).success).toBe(true);
  });
});
