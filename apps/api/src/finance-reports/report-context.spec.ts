import { describe, expect, it } from 'vitest';
import { chunks, dayStart, minor, periodBounds, vatSplit } from './report-context.js';

describe('rapor yardımcıları', () => {
  it('KDV dahil tutarı net ve KDV olarak ayırır; toplam korunur', () => {
    expect(vatSplit(5_000n, 2_000)).toEqual({ net: 4_167n, vat: 833n });
    expect(vatSplit(12_000n, 2_000)).toEqual({ net: 10_000n, vat: 2_000n });
    expect(vatSplit(-5_000n, 2_000)).toEqual({ net: -4_167n, vat: -833n });
    expect(vatSplit(1n, 2_000)).toEqual({ net: 1n, vat: 0n });
    expect(vatSplit(999n, 0)).toEqual({ net: 999n, vat: 0n });
  });

  it('dönem yerel gün başlarıyla; yaz saati geçişinde doğru', () => {
    expect(dayStart('2026-12-11', 'Europe/Istanbul').toISOString()).toBe(
      '2026-12-10T21:00:00.000Z',
    );
    expect(
      periodBounds({ fromDay: '2026-03-28', toDay: '2026-03-29', timeZone: 'Europe/Sofia' }),
    ).toEqual({
      from: new Date('2026-03-27T22:00:00.000Z'),
      to: new Date('2026-03-29T21:00:00.000Z'),
    });
  });

  it('tutar dönüşümü ve parçalama', () => {
    expect(minor(12n)).toBe(12);
    expect(minor(null)).toBeNull();
    expect(() => minor(2n ** 60n)).toThrow(RangeError);
    expect(chunks([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunks([], 2)).toEqual([]);
  });
});
