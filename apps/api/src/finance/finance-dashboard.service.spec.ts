import { describe, expect, it, vi } from 'vitest';
import {
  addDays,
  DEFAULT_RANGE_DAYS,
  FinanceDashboardService,
  resolveRange,
} from './finance-dashboard.service.js';

const NOW = new Date('2026-12-11T21:30:00Z'); // İstanbul'da 12.12 00:30, Sofya'da 11.12 23:30
const TZ = 'Europe/Istanbul';

describe('dönem', () => {
  it('gün ekleme ay ve yıl sınırını geçer', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('varsayılan son 30 gün, marketin yerel bugünü dahil', () => {
    expect(resolveRange({}, TZ, NOW)).toEqual({ from: '2026-11-13', to: '2026-12-12' });
    expect(resolveRange({}, 'Europe/Sofia', NOW)).toEqual({ from: '2026-11-12', to: '2026-12-11' });
  });

  it('ters, gelecek, geçersiz ve çok uzun aralık düzeltilir', () => {
    expect(resolveRange({ from: '2026-12-10', to: '2026-12-01' }, TZ, NOW)).toEqual({
      from: '2026-12-01',
      to: '2026-12-10',
    });
    expect(resolveRange({ from: '2026-12-01', to: '2027-05-01' }, TZ, NOW)).toEqual({
      from: '2026-12-01',
      to: '2026-12-12',
    });
    expect(resolveRange({ from: '01.12.2026', to: '2026-13-40' }, TZ, NOW).from).toBe(
      addDays('2026-12-12', -(DEFAULT_RANGE_DAYS - 1)),
    );
    expect(resolveRange({ from: '2020-01-01', to: '2026-12-01' }, TZ, NOW)).toEqual({
      from: '2025-12-01',
      to: '2026-12-01',
    });
  });
});

describe('FinanceDashboardService.overview', () => {
  function setup(daily: unknown[], balances: unknown[], outcomes: unknown[]) {
    const queryRaw = vi
      .fn()
      .mockResolvedValueOnce(daily)
      .mockResolvedValueOnce(balances)
      .mockResolvedValueOnce(outcomes);
    const db = {
      $queryRaw: queryRaw,
      withdrawal: {
        count: vi.fn(async (args: { where: { status: string } }) =>
          args.where.status === 'REVIEW' ? 2 : 1,
        ),
      },
      paymentCommand: { count: vi.fn(async () => 3) },
      reconciliationIssue: { count: vi.fn(async () => 4) },
    };
    return { service: new FinanceDashboardService({ db: () => db } as never), db, queryRaw };
  }

  it('günlük seriler, toplamlar, anlık bakiyeler, iade oranı ve uyarılar', async () => {
    const { service } = setup(
      [
        { day: '2026-12-10', type: 'ESCROW', inflow: 100_000n, net: 0n },
        { day: '2026-12-10', type: 'PLATFORM_COMMISSION', inflow: 5_000n, net: 4_000n },
        { day: '2026-12-11', type: 'PROMOTION_REVENUE', inflow: 2_490n, net: 2_490n },
        { day: '2026-12-11', type: 'REFUNDS', inflow: 10_000n, net: 10_000n },
        { day: '2026-12-11', type: 'PAYOUTS_SENT', inflow: 50_000n, net: 50_000n },
        { day: '2026-12-11', type: 'COD_COURIER', inflow: 7_000n, net: 7_000n },
        { day: '2026-12-11', type: 'ESCROW', inflow: null, net: null },
        { day: '2020-01-01', type: 'ESCROW', inflow: 1n, net: 1n },
      ],
      [
        { type: 'ESCROW', balance: 90_000n },
        { type: 'SELLER_AVAILABLE', balance: 25_000n },
      ],
      [
        { to: 'COMPLETED', count: 3n },
        { to: 'REFUNDED', count: 1n },
      ],
    );
    const result = await service.overview('TR', { from: '2026-12-10', to: '2026-12-11' }, NOW);
    expect(result.range).toEqual({ from: '2026-12-10', to: '2026-12-11' });
    expect(result.daily).toEqual([
      {
        day: '2026-12-10',
        collections: 100_000,
        payouts: 0,
        commission: 4_000,
        promotions: 0,
        subscriptions: 0,
        refunds: 0,
        cod: 0,
      },
      {
        day: '2026-12-11',
        collections: 0,
        payouts: 50_000,
        commission: 0,
        promotions: 2_490,
        subscriptions: 0,
        refunds: 10_000,
        cod: 7_000,
      },
    ]);
    expect(result.totals).toMatchObject({
      collections: { amountMinor: 100_000, currency: 'TRY' },
      commission: { amountMinor: 4_000 },
      promotions: { amountMinor: 2_490 },
    });
    expect(result.snapshot).toEqual({
      escrow: { amountMinor: 90_000, currency: 'TRY' },
      sellerAvailable: { amountMinor: 25_000, currency: 'TRY' },
      payoutsInProgress: { amountMinor: 0, currency: 'TRY' },
    });
    expect(result.refundRate).toEqual({
      byAmount: 1_000,
      byOrders: 2_500,
      refundedOrders: 1,
      settledOrders: 4,
    });
    expect(result.alerts).toEqual({
      withdrawalsInReview: 2,
      failedCommands: 3,
      failedPayouts: 1,
      openReconciliationIssues: 4,
    });
  });

  it('hareket yoksa oranlar null; BG para birimi EUR', async () => {
    const { service } = setup([], [], []);
    const result = await service.overview('BG', {}, NOW);
    expect(result.daily).toHaveLength(DEFAULT_RANGE_DAYS);
    expect(result.currency).toBe('EUR');
    expect(result.refundRate).toMatchObject({ byAmount: null, byOrders: null });
  });
});
