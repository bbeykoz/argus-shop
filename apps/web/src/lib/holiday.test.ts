import { describe, expect, it } from 'vitest';
import { daysLeft, holidayPresets } from './holiday';

describe('tatil günleri', () => {
  it('hazır süreler bugünden sayılır, aralığı aşan süre çıkmaz', () => {
    expect(holidayPresets('2027-01-01', '2027-01-30')).toEqual([
      { days: 3, day: '2027-01-03' },
      { days: 7, day: '2027-01-07' },
      { days: 14, day: '2027-01-14' },
      { days: 30, day: '2027-01-30' },
    ]);
    expect(holidayPresets('2027-01-01', '2027-01-10').map((p) => p.days)).toEqual([3, 7]);
    expect(holidayPresets('2027-01-01', '2027-01-02')).toEqual([]);
  });

  it('kalan gün en az birdir', () => {
    expect(daysLeft('2027-01-07', '2027-01-01')).toBe(7);
    expect(daysLeft('2027-01-01', '2027-01-01')).toBe(1);
    expect(daysLeft('2026-12-31', '2027-01-01')).toBe(1);
  });
});
