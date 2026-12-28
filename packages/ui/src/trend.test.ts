import { describe, expect, it } from 'vitest';
import { axisWidth, niceMax, trendOf } from './trend.js';

describe('grafik serisi', () => {
  it('eksen üst sınırı yuvarlak sayı', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(1)).toBe(1);
    expect(niceMax(3)).toBe(5);
    expect(niceMax(12)).toBe(20);
    expect(niceMax(480)).toBe(500);
    expect(niceMax(501)).toBe(1000);
  });

  it('eksen boşluğu en uzun etikete göre büyür', () => {
    expect(axisWidth([])).toBe(44);
    expect(axisWidth(['0', '50'])).toBe(44);
    expect(axisWidth(['0', '50.000', '100.000'])).toBe(63);
  });

  it('veri yoksa boşluk, eksen tam sayı', () => {
    const day = (active: number | null, listings: number) => ({
      day: '2026-12-01',
      active,
      listings,
    });
    const format = { day: () => '01.12.2026', number: (n: number) => `${n}`, noData: '—' };
    const active = trendOf([day(null, 1), day(3, 0)], (row) => row.active, format);
    expect(active.points.map((p) => p.text)).toEqual(['—', '3']);
    expect(active).toMatchObject({ max: 5, ticks: [{ value: 0 }, { value: 5, label: '5' }] });
    expect(trendOf([], () => 0, format)).toMatchObject({ max: 1, points: [] });
  });

  it('eksen etiketi noktadan ayrı biçimlenebilir (kısa tutar)', () => {
    const trend = trendOf([{ day: '2026-12-01', net: 18 }], (row) => row.net, {
      day: (value) => value,
      number: (n) => `${n},00 ₺`,
      tick: (n) => `${n}`,
      noData: '—',
    });
    expect(trend.points[0]?.text).toBe('18,00 ₺');
    expect(trend.ticks.map((tick) => tick.label)).toEqual(['0', '10', '20']);
  });
});
