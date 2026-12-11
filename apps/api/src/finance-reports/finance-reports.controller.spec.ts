import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import { STAFF_ROLE } from '../staff/staff.guard.js';
import { FinanceReportsController, reportRequestSchema } from './finance-reports.controller.js';
import { FinanceReportsQueue } from './finance-reports.queue.js';

const user = { userId: 'u', market: 'TR' } as AuthUser;
const meta = { ip: '127.0.0.1', userAgent: 'vitest' };

describe('rapor uçları', () => {
  it('FINANCE ister; yeni istek kuyruğa girer, bekleyen tekrar girmez', async () => {
    expect(Reflect.getMetadata(STAFF_ROLE, FinanceReportsController)).toEqual(['FINANCE']);
    const report = { id: 'tr_abc' };
    const reports = {
      list: vi.fn(),
      request: vi
        .fn()
        .mockResolvedValueOnce({ report, created: true })
        .mockResolvedValueOnce({ report, created: false }),
      download: vi.fn(),
    };
    const queue = { enqueue: vi.fn() };
    const c = new FinanceReportsController(reports as never, queue as never);
    await c.list('bg', '3');
    await c.list('bg', 'x');
    expect(reports.list.mock.calls).toEqual([
      ['BG', 3],
      ['BG', 0],
    ]);
    expect(await c.request('tr', { kind: 'COMMISSION', locale: 'tr' }, user, meta)).toBe(report);
    await c.request('tr', { kind: 'DAC7', year: 2026, locale: 'tr' }, user, meta);
    expect(reports.request.mock.calls[1]![1]).toEqual({ kind: 'DAC7', year: 2026 });
    expect(queue.enqueue.mock.calls).toEqual([['TR', 'abc']]);
    await c.download('tr', 'tr_abc', user, meta);
    expect(reports.download).toHaveBeenCalledWith('TR', 'tr_abc', user, meta);
  });

  it('istek şeması', () => {
    expect(reportRequestSchema.safeParse({ kind: 'COMMISSION', locale: 'tr' }).success).toBe(true);
    expect(
      reportRequestSchema.safeParse({ kind: 'SETTLEMENT', from: '01.12.2026', locale: 'tr' })
        .success,
    ).toBe(false);
    expect(reportRequestSchema.safeParse({ kind: 'DAC7', locale: 'bg' }).success).toBe(false);
    expect(reportRequestSchema.safeParse({ kind: 'OTHER', locale: 'bg' }).success).toBe(false);
  });

  it('kuyruk işleri', async () => {
    const reports = { process: vi.fn(async () => 'DONE'), sweep: vi.fn(async () => 2) };
    const queue = new FinanceReportsQueue(
      { JOBS_WORKER_ENABLED: false } as never,
      reports as never,
    );
    expect(await queue.handle({ name: 'build', data: { market: 'TR', id: 'r' } })).toBe('DONE');
    expect(await queue.handle({ name: 'sweep', data: {} })).toBe(2);
    await expect(queue.handle({ name: 'x', data: {} })).rejects.toThrow('Bilinmeyen iş');
    await queue.onApplicationBootstrap();
    await queue.onModuleDestroy();
  });
});
