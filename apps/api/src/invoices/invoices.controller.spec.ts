import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import {
  AdminInvoicesController,
  invoiceCancelSchema,
  invoiceRunSchema,
  MyInvoicesController,
} from './invoices.controller.js';
import { InvoicesQueue } from './invoices.queue.js';

const user = { userId: 'u', market: 'TR' } as AuthUser;
const meta = { ip: '127.0.0.1', userAgent: 'vitest' };

function services() {
  return {
    listMine: vi.fn(async (..._args: unknown[]) => ({ items: [], hasMore: false })),
    downloadMine: vi.fn(async (..._args: unknown[]) => ({ url: 'u' })),
    list: vi.fn(async (..._args: unknown[]) => ({ items: [], hasMore: false })),
    runByStaff: vi.fn(async (..._args: unknown[]) => ['a', 'b']),
    retry: vi.fn(async (..._args: unknown[]) => 'a'),
    cancel: vi.fn(async (..._args: unknown[]) => undefined),
    download: vi.fn(async (..._args: unknown[]) => ({ url: 'u' })),
    runPeriod: vi.fn(async (..._args: unknown[]) => ['x']),
    issue: vi.fn(async (..._args: unknown[]) => 'ISSUED'),
  };
}

describe('fatura uçları', () => {
  it('satıcı: kendi listesi ve indirme', async () => {
    const invoices = services();
    const c = new MyInvoicesController(invoices as never);
    await c.list(user, '2');
    await c.list(user, '-1');
    expect(invoices.listMine.mock.calls).toEqual([
      [user, 2],
      [user, 0],
    ]);
    await c.download(user, 'tr_x');
    expect(invoices.downloadMine).toHaveBeenCalledWith(user, 'tr_x');
  });

  it('personel: filtre, dönem çalıştırma, yeniden deneme, iptal, indirme', async () => {
    const invoices = services();
    const queue = { enqueueIssue: vi.fn(async (..._args: unknown[]) => undefined) };
    const c = new AdminInvoicesController(invoices as never, queue as never);
    await c.list('tr', 'FAILED', '2027-01', '1');
    await c.list('tr', 'NOPE', '2027-1', undefined);
    expect(invoices.list.mock.calls).toEqual([
      ['TR', { status: 'FAILED', period: '2027-01', page: 1 }],
      ['TR', { page: 0 }],
    ]);
    expect(await c.run('tr', { period: '2027-01' }, user, meta)).toEqual({ created: 2 });
    expect(queue.enqueueIssue).toHaveBeenCalledWith('TR', ['a', 'b']);
    expect(await c.retry('tr', 'tr_a', user, meta)).toEqual({ status: 'queued' });
    expect(queue.enqueueIssue).toHaveBeenLastCalledWith('TR', ['a'], true);
    expect(await c.cancel('tr', 'tr_a', { note: 'Yanlış dönem için kesildi' }, user, meta)).toEqual(
      { status: 'CANCELLED' },
    );
    expect(invoices.cancel).toHaveBeenCalledWith(
      'TR',
      'tr_a',
      'Yanlış dönem için kesildi',
      user,
      meta,
    );
    await c.download('tr', 'tr_a', user, meta);
    expect(invoices.download).toHaveBeenCalledWith('TR', 'tr_a', user, meta);
  });

  it('gövde şemaları', () => {
    expect(invoiceRunSchema.safeParse({ period: '2027-01' }).success).toBe(true);
    expect(invoiceRunSchema.safeParse({ period: '2027-13' }).success).toBe(false);
    expect(invoiceCancelSchema.safeParse({ note: 'kısa' }).success).toBe(false);
    expect(invoiceCancelSchema.safeParse({ note: 'Yeterince uzun gerekçe' }).success).toBe(true);
  });

  it('kuyruk işleri: dönem işi önceki ayı faturalar ve kesimleri kuyruğa alır', async () => {
    const invoices = services();
    const queue = new InvoicesQueue({ JOBS_WORKER_ENABLED: false } as never, invoices as never);
    const enqueue = vi.spyOn(queue, 'enqueueIssue').mockResolvedValue(undefined);
    const now = new Date('2027-03-01T02:00:00Z');
    expect(await queue.handle({ name: 'run', data: { market: 'TR' } }, now)).toBe(1);
    expect(invoices.runPeriod).toHaveBeenCalledWith('TR', '2027-02', now);
    expect(enqueue).toHaveBeenCalledWith('TR', ['x']);
    await queue.handle({ name: 'run', data: { market: 'BG', period: '2026-12' } }, now);
    expect(invoices.runPeriod).toHaveBeenLastCalledWith('BG', '2026-12', now);
    expect(await queue.handle({ name: 'issue', data: { market: 'TR', id: 'i' } })).toBe('ISSUED');
    await expect(queue.handle({ name: 'x', data: {} })).rejects.toThrow('Bilinmeyen iş');
    enqueue.mockRestore();
    await queue.enqueueIssue('TR', []);
    await queue.onApplicationBootstrap();
    await queue.onModuleDestroy();
  });
});
