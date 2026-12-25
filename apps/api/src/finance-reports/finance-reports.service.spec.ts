import { describe, expect, it, vi } from 'vitest';
import { rejection } from '../../test/kyc-helpers.js';
import type { AuthUser } from '../auth/auth.types.js';
import { FinanceReportsService, REPORT_PAGE_SIZE } from './finance-reports.service.js';

const R = '0193a5b2-7c1e-7f00-8a00-000000000001';
const STAFF = '0193a5b2-7c1e-7f00-8a00-000000000002';
const NOW = new Date('2026-12-11T10:00:00Z');
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const staff = { userId: STAFF, market: 'TR' } as AuthUser;

const row = (over: Record<string, unknown> = {}) => ({
  id: R,
  kind: 'COMMISSION',
  status: 'PENDING',
  fromDay: new Date('2026-11-12T00:00:00Z'),
  toDay: new Date('2026-12-11T00:00:00Z'),
  locale: 'tr',
  requestedById: STAFF,
  fileKey: null,
  rowCount: null,
  error: null,
  createdAt: NOW,
  completedAt: null,
  expiresAt: null,
  ...over,
});

function setup() {
  const reportExport = {
    findFirst: vi.fn(async (..._args: unknown[]) => null as unknown),
    findUnique: vi.fn(async (..._args: unknown[]) => row() as unknown),
    findMany: vi.fn(async (..._args: unknown[]) => [] as unknown[]),
    create: vi.fn(async (args: { data: Record<string, unknown> }) => row(args.data)),
    update: vi.fn(async (..._args: unknown[]) => row()),
    updateMany: vi.fn(async (..._args: unknown[]) => ({ count: 1 })),
  };
  const empty = { findMany: vi.fn(async (..._args: unknown[]) => []) };
  const db = {
    reportExport,
    payment: empty,
    promotionPurchase: empty,
    storePurchase: empty,
    groupPayment: empty,
    paymentCommand: empty,
    withdrawal: empty,
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(db)),
  };
  const storage = {
    put: vi.fn(async (..._args: unknown[]) => undefined),
    delete: vi.fn(async (..._args: unknown[]) => undefined),
    createDownload: vi.fn(async (..._args: unknown[]) => 'https://s3.example/report'),
  };
  const provider = { settlementReport: vi.fn(async (..._args: unknown[]) => []) };
  const audit = { record: vi.fn(async (..._args: unknown[]) => undefined) };
  const service = new FinanceReportsService(
    { db: () => db } as never,
    storage as never,
    { for: () => provider } as never,
    { decrypt: (_m: string, v: string) => v } as never,
    audit as never,
  );
  return { service, db, reportExport, storage, provider, audit };
}

describe('finans raporu istekleri', () => {
  it('dönem: varsayılan 30 gün, kuruluş raporu 31 güne kırpılır, DAC7 takvim yılı', async () => {
    const { service, reportExport, audit } = setup();
    const first = await service.request('TR', { kind: 'COMMISSION' }, 'en', staff, META, NOW);
    expect(first.created).toBe(true);
    expect(reportExport.create.mock.calls[0]![0].data).toMatchObject({
      kind: 'COMMISSION',
      fromDay: new Date('2026-11-12T00:00:00Z'),
      toDay: new Date('2026-12-11T00:00:00Z'),
      locale: 'en',
      requestedById: STAFF,
    });
    expect(audit.record.mock.calls[0]![2]).toMatchObject({ action: 'finance.report_requested' });
    await service.request(
      'TR',
      { kind: 'SETTLEMENT', from: '2026-01-01', to: '2026-12-11' },
      'xx',
      staff,
      META,
      NOW,
    );
    expect(reportExport.create.mock.calls[1]![0].data).toMatchObject({
      fromDay: new Date('2026-11-11T00:00:00Z'),
      locale: 'tr',
    });
    await service.request('BG', { kind: 'DAC7', year: 2026 }, 'bg', staff, META, NOW);
    expect(reportExport.create.mock.calls[2]![0].data).toMatchObject({
      fromDay: new Date('2026-01-01T00:00:00Z'),
      toDay: new Date('2026-12-31T00:00:00Z'),
    });
  });

  it('aynı dönemde bekleyen istek yenisini açmaz; DAC7 TR’de yok; yıl sınırı', async () => {
    const { service, reportExport } = setup();
    reportExport.findFirst.mockResolvedValueOnce(row());
    expect(
      (await service.request('TR', { kind: 'COMMISSION' }, 'tr', staff, META, NOW)).created,
    ).toBe(false);
    expect(reportExport.create).not.toHaveBeenCalled();
    const tr = await rejection(
      service.request('TR', { kind: 'DAC7', year: 2026 }, 'tr', staff, META, NOW),
    );
    expect([tr.key, tr.getStatus()]).toEqual(['payment.errors.reportUnavailable', 422]);
    for (const year of [2022, 2027, 2026.5]) {
      const error = await rejection(
        service.request('BG', { kind: 'DAC7', year }, 'bg', staff, META, NOW),
      );
      expect(error.key).toBe('payment.errors.reportPeriod');
    }
  });

  it('liste ve türler', async () => {
    const { service, reportExport } = setup();
    reportExport.findMany.mockResolvedValueOnce(
      Array.from({ length: REPORT_PAGE_SIZE + 1 }, () => row()),
    );
    const list = await service.list('TR', 1);
    expect(list.hasMore).toBe(true);
    expect(list.items).toHaveLength(REPORT_PAGE_SIZE);
    expect(list.items[0]).toMatchObject({
      id: `tr_${R}`,
      from: '2026-11-12',
      to: '2026-12-11',
      error: null,
    });
    expect(list.kinds).toEqual(['COMMISSION', 'SETTLEMENT', 'ADS']);
    expect(service.kinds('BG')).toEqual(['COMMISSION', 'SETTLEMENT', 'ADS', 'DAC7']);
    expect(reportExport.findMany.mock.calls[0]![0]).toMatchObject({ skip: REPORT_PAGE_SIZE });
  });
});

describe('üretim, indirme ve silme', () => {
  it('kuruluş raporu üretilir, depoya yazılır, saklama süresi işlenir', async () => {
    const { service, reportExport, storage } = setup();
    reportExport.findUnique.mockResolvedValueOnce(row({ kind: 'SETTLEMENT' }));
    expect(await service.process('TR', R, NOW)).toBe('DONE');
    expect(storage.put).toHaveBeenCalledWith(
      `reports/tr/${R}.xlsx`,
      expect.any(Uint8Array),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(reportExport.update).toHaveBeenCalledWith({
      where: { id: R },
      data: {
        status: 'DONE',
        fileKey: `reports/tr/${R}.xlsx`,
        rowCount: 0,
        completedAt: NOW,
        expiresAt: new Date('2027-01-10T10:00:00Z'),
      },
    });
    reportExport.findUnique.mockResolvedValueOnce(row({ status: 'DONE' }));
    expect(await service.process('TR', R, NOW)).toBe('SKIPPED');
    await service.markFailed('TR', R, 'x'.repeat(600));
    expect(reportExport.updateMany).toHaveBeenCalledWith({
      where: { id: R, status: 'PENDING' },
      data: { status: 'FAILED', error: 'x'.repeat(500) },
    });
  });

  it('indirme yalnızca hazır dosyada; kısa ömürlü bağlantı ve denetim', async () => {
    const { service, reportExport, storage, audit } = setup();
    expect((await rejection(service.download('TR', `tr_${R}`, staff, META, NOW))).key).toBe(
      'payment.errors.reportNotReady',
    );
    reportExport.findUnique.mockResolvedValueOnce(
      row({
        status: 'DONE',
        fileKey: 'reports/tr/x.xlsx',
        expiresAt: new Date('2026-12-01T00:00:00Z'),
      }),
    );
    expect((await rejection(service.download('TR', `tr_${R}`, staff, META, NOW))).getStatus()).toBe(
      409,
    );
    reportExport.findUnique.mockResolvedValueOnce(
      row({
        status: 'DONE',
        fileKey: 'reports/tr/x.xlsx',
        expiresAt: new Date('2027-01-01T00:00:00Z'),
      }),
    );
    expect(await service.download('TR', `tr_${R}`, staff, META, NOW)).toEqual({
      url: 'https://s3.example/report',
    });
    expect(storage.createDownload).toHaveBeenCalledWith(
      'reports/tr/x.xlsx',
      300,
      'argus-tr-commission-2026-11-12_2026-12-11.xlsx',
    );
    expect(audit.record.mock.calls.at(-1)![2]).toMatchObject({
      action: 'finance.report_downloaded',
      targetId: R,
    });
    expect((await rejection(service.download('TR', `bg_${R}`, staff, META, NOW))).getStatus()).toBe(
      404,
    );
    reportExport.findUnique.mockResolvedValueOnce(null);
    expect((await rejection(service.download('TR', `tr_${R}`, staff, META, NOW))).getStatus()).toBe(
      404,
    );
  });

  it('süresi dolan dosyalar silinir; silme hatası diğerlerini durdurmaz', async () => {
    const { service, reportExport, storage } = setup();
    reportExport.findMany
      .mockResolvedValueOnce([
        row({ id: 'a', status: 'DONE', fileKey: 'k1' }),
        row({ id: 'b', status: 'DONE', fileKey: 'k2' }),
      ])
      .mockResolvedValueOnce([]);
    storage.delete.mockRejectedValueOnce(new Error('s3 down'));
    expect(await service.sweep(NOW)).toBe(1);
    expect(reportExport.update).toHaveBeenCalledWith({
      where: { id: 'b' },
      data: { status: 'EXPIRED', fileKey: null },
    });
  });
});
