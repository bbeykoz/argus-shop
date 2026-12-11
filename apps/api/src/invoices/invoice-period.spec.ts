import { describe, expect, it, vi } from 'vitest';
import {
  isClosedPeriod,
  isPeriod,
  periodCommissions,
  periodDays,
  periodRange,
  previousPeriod,
  totalsOf,
} from './invoice-period.js';

const IST = 'Europe/Istanbul';
const SOF = 'Europe/Sofia';

describe('fatura dönemi', () => {
  it('ayın günleri: artık yıl şubatı, aralık', () => {
    expect(periodDays('2028-02')).toEqual({ first: '2028-02-01', last: '2028-02-29' });
    expect(periodDays('2027-12')).toEqual({ first: '2027-12-01', last: '2027-12-31' });
    expect(() => periodDays('2027-13')).toThrow(/Geçersiz/);
    expect(isPeriod('2027-01')).toBe(true);
    expect(isPeriod('2027-1')).toBe(false);
  });

  it('aralık marketin saat diliminde', () => {
    expect(periodRange('2027-01', IST)).toEqual({
      from: new Date('2026-12-31T21:00:00Z'),
      to: new Date('2027-01-31T21:00:00Z'),
    });
    // Sofya mart sonunda yaz saatine geçer: nisan başı UTC+3.
    expect(periodRange('2027-03', SOF).to).toEqual(new Date('2027-03-31T21:00:00Z'));
  });

  it('önceki ay ve kapanmış dönem yerel takvimle', () => {
    expect(previousPeriod(new Date('2027-01-01T01:00:00Z'), IST)).toBe('2026-12');
    // UTC'de hâlâ 31 aralık, İstanbul'da 1 ocak.
    expect(previousPeriod(new Date('2026-12-31T22:30:00Z'), IST)).toBe('2026-12');
    expect(previousPeriod(new Date('2027-05-15T10:00:00Z'), SOF)).toBe('2027-04');
    expect(isClosedPeriod('2027-04', new Date('2027-05-01T00:30:00Z'), SOF)).toBe(true);
    expect(isClosedPeriod('2027-05', new Date('2027-05-20T00:00:00Z'), SOF)).toBe(false);
    expect(isClosedPeriod('2027-06', new Date('2027-05-20T00:00:00Z'), SOF)).toBe(false);
  });

  it('satıcı komisyonu: alıcı hizmet bedeli düşülür, satıcı komisyonuyla sınırlanır, sıfır atlanır', async () => {
    const S1 = 'seller-1';
    const S2 = 'seller-2';
    const rows = [
      // 120,00 satıcı komisyonu + 20,00 alıcı bedeli.
      {
        orderId: 'o1',
        sellerId: S1,
        listingTitle: 'Kazak',
        day: '2027-01-05',
        commission: 14_000n,
        buyerServiceFeeMinor: 2_000n,
        sellerCommissionMinor: 12_000n,
      },
      // Dönem içi kısmi iade: komisyon yarıya indi.
      {
        orderId: 'o2',
        sellerId: S1,
        listingTitle: 'Ayakkabı',
        day: '2027-01-09',
        commission: 3_000n,
        buyerServiceFeeMinor: 0n,
        sellerCommissionMinor: 6_000n,
      },
      // Yalnızca alıcı bedeli kaldı: satıcıdan komisyon yok.
      {
        orderId: 'o3',
        sellerId: S2,
        listingTitle: 'Saat',
        day: '2027-01-10',
        commission: 1_000n,
        buyerServiceFeeMinor: 1_000n,
        sellerCommissionMinor: 5_000n,
      },
      // Defterde satıcı komisyonundan fazla görünse de sınır.
      {
        orderId: 'o4',
        sellerId: S2,
        listingTitle: 'x'.repeat(250),
        day: '2027-01-11',
        commission: 9_000n,
        buyerServiceFeeMinor: 0n,
        sellerCommissionMinor: 6_000n,
      },
    ];
    const db = { $queryRaw: vi.fn(async (..._args: unknown[]) => rows) };
    const result = await periodCommissions(db as never, '2027-01', IST, 2_000);
    expect([...result.keys()]).toEqual([S1, S2]);
    expect(result.get(S1)).toEqual([
      {
        kind: 'COMMISSION',
        reference: 'o1',
        description: 'Kazak',
        day: '2027-01-05',
        grossMinor: 12_000n,
        netMinor: 10_000n,
        vatMinor: 2_000n,
      },
      {
        kind: 'COMMISSION',
        reference: 'o2',
        description: 'Ayakkabı',
        day: '2027-01-09',
        grossMinor: 3_000n,
        netMinor: 2_500n,
        vatMinor: 500n,
      },
    ]);
    const s2 = result.get(S2)!;
    expect(s2).toHaveLength(1);
    expect(s2[0]).toMatchObject({ reference: 'o4', grossMinor: 6_000n, netMinor: 5_000n });
    expect(s2[0]!.description).toHaveLength(200);
    expect(totalsOf(result.get(S1)!)).toEqual({
      grossMinor: 15_000n,
      netMinor: 12_500n,
      vatMinor: 2_500n,
    });
  });
});
