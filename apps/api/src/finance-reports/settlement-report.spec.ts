import { createTranslator } from '@argus/i18n';
import { describe, expect, it, vi } from 'vitest';
import { compareSettlement, settlementReport } from './settlement-report.js';

const rec = (
  entity: 'charge' | 'refund' | 'approve' | 'payout',
  reference: string,
  amountMinor: number,
  currency = 'TRY',
) => ({
  entity,
  reference,
  amountMinor,
  currency,
});

describe('kuruluş raporu karşılaştırması', () => {
  it('eşleşen, tutar farkı, eksikler; farklar üstte', () => {
    const lines = compareSettlement(
      [
        rec('charge', 'c1', 100),
        rec('payout', 'p1', 50),
        rec('refund', 'r1', 30),
        rec('approve', 'a1', 10, 'TRY'),
      ],
      [
        rec('charge', 'c1', 100),
        rec('payout', 'p1', 40),
        rec('charge', 'x9', 70),
        rec('approve', 'a1', 10, 'EUR'),
      ],
    );
    expect(lines.map((l) => [l.entity, l.reference, l.status])).toEqual([
      ['charge', 'x9', 'MISSING_LOCALLY'],
      ['approve', 'a1', 'AMOUNT_MISMATCH'],
      ['refund', 'r1', 'MISSING_AT_PROVIDER'],
      ['payout', 'p1', 'AMOUNT_MISMATCH'],
      ['charge', 'c1', 'MATCHED'],
    ]);
  });

  it('dosya: dönemin kuruluş kayıtları ve özet', async () => {
    const empty = { findMany: vi.fn(async () => []) };
    const db = {
      payment: {
        findMany: vi.fn(async () => [{ providerRef: 'c1', amountMinor: 100n, currency: 'TRY' }]),
      },
      promotionPurchase: empty,
      storePurchase: empty,
      groupPayment: empty,
      paymentCommand: empty,
      withdrawal: empty,
    };
    const provider = { settlementReport: vi.fn(async () => [rec('charge', 'c1', 90)]) };
    const output = await settlementReport(
      {
        db: db as never,
        market: 'TR',
        locale: 'tr',
        t: createTranslator('tr'),
        fromDay: '2026-12-01',
        toDay: '2026-12-11',
        timeZone: 'Europe/Istanbul',
      },
      provider as never,
    );
    expect(provider.settlementReport).toHaveBeenCalledWith({
      market: 'TR',
      from: new Date('2026-11-30T21:00:00.000Z'),
      to: new Date('2026-12-11T21:00:00.000Z'),
    });
    expect(output.rowCount).toBe(1);
    expect(output.sheets[0]!.rows).toEqual([['Tahsilat', 'c1', 100, 90, -10, 'Tutar farkı']]);
    expect(output.sheets[1]!.rows).toEqual([
      ['Eşleşti', 0],
      ['Tutar farkı', 1],
      ['Kuruluş raporunda yok', 0],
      ['Bizde kaydı yok', 0],
    ]);
  });
});
