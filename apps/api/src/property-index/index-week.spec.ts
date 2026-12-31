import { changeSince, isoDay, weekStart, yearsToPay } from './index-week.js';

describe('weekStart', () => {
  it('haftanın pazartesisi; gün marketin saat dilimine göredir', () => {
    // 27.12.2026 pazar, UTC 22:30: İstanbul'da pazartesi olmuştur.
    const sunday = new Date('2026-12-27T22:30:00.000Z');
    expect(isoDay(weekStart(sunday, 'Europe/Istanbul'))).toBe('2026-12-28');
    expect(isoDay(weekStart(sunday, 'UTC'))).toBe('2026-12-21');
    expect(isoDay(weekStart(new Date('2026-12-30T12:00:00.000Z'), 'Europe/Sofia'))).toBe(
      '2026-12-28',
    );
  });
});

describe('changeSince', () => {
  const week = new Date('2026-12-28T00:00:00.000Z');
  const point = (day: string, medianMinor: number) => ({
    week: new Date(`${day}T00:00:00.000Z`),
    medianMinor,
  });

  it('on iki hafta öncesine en yakın kayıttan fark', () => {
    const points = [point('2026-09-28', 90), point('2026-10-05', 100), point('2026-12-21', 124)];
    expect(changeSince(points, 125, week)).toBe(2_500);
    expect(changeSince(points, 80, week)).toBe(-2_000);
  });

  it('o günlerde kayıt ya da bugünkü fiyat yoksa değişim söylenmez', () => {
    expect(changeSince([point('2026-11-30', 100)], 125, week)).toBeNull();
    expect(changeSince([point('2026-10-05', 0)], 125, week)).toBeNull();
    expect(changeSince([point('2026-10-05', 100)], null, week)).toBeNull();
  });
});

describe('yearsToPay', () => {
  it('satılık fiyat bölü yıllık kira, bir ondalık', () => {
    expect(yearsToPay(6_000_000, 25_000)).toBe(20);
    expect(yearsToPay(100, 7)).toBe(1.2);
    expect(yearsToPay(null, 25_000)).toBeNull();
    expect(yearsToPay(6_000_000, undefined)).toBeNull();
  });
});
