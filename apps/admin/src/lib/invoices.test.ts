import { describe, expect, it } from 'vitest';
import { invoiceFilter, invoiceQuery, isPeriodValue, periodText, previousMonth } from './invoices';

describe('fatura filtresi', () => {
  it('durum ve dönem adres satırından; geçersizler atlanır', () => {
    expect(invoiceFilter({ status: 'FAILED', period: '2027-01' })).toEqual({
      status: 'FAILED',
      period: '2027-01',
    });
    expect(invoiceFilter({ status: 'x', period: '2027-13' })).toEqual({});
    expect(invoiceFilter({ status: ['FAILED'] })).toEqual({});
    expect(invoiceQuery({ status: 'FAILED', period: '2027-01' }, 2)).toBe(
      '?status=FAILED&period=2027-01&page=2',
    );
    expect(invoiceQuery({}, 0)).toBe('');
  });

  it('dönem biçimleri', () => {
    expect(isPeriodValue('2027-01')).toBe(true);
    expect(isPeriodValue('2027-1')).toBe(false);
    expect(isPeriodValue(null)).toBe(false);
    expect(periodText('2027-01')).toBe('01.2027');
    expect(periodText('x')).toBe('x');
    expect(previousMonth('2027-01-15')).toBe('2026-12');
    expect(previousMonth('2027-10-01')).toBe('2027-09');
  });
});
