import { describe, expect, it } from 'vitest';
import {
  addDays,
  analyticsHref,
  analyticsQuery,
  changeOf,
  funnelWidths,
  niceMax,
  presetRange,
  shareWidths,
  trendOf,
} from './analytics';

const CATEGORY = '0193a000-0000-7000-8000-00000000000a';

describe('analitik panosu yardımcıları', () => {
  it('API sorgusu yalnızca geçerli gün ve kategori kimliğini taşır', () => {
    expect(analyticsQuery({})).toBe('');
    expect(
      analyticsQuery({ from: '2026-12-01', to: '07.12.2026', category: CATEGORY, page: '2' }),
    ).toBe(`?from=2026-12-01&category=${CATEGORY}`);
    expect(analyticsQuery({ category: 'vehicles', to: ['2026-12-01'] })).toBe('');
  });

  it('kısayol dönemi ve sayfa adresi', () => {
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(presetRange('2026-12-17', 7)).toEqual({ from: '2026-12-11', to: '2026-12-17' });
    expect(analyticsHref('/tr/analytics', { from: '2026-12-01', to: '2026-12-07' }, null)).toBe(
      '/tr/analytics?from=2026-12-01&to=2026-12-07',
    );
    expect(analyticsHref('/tr/analytics', { from: '2026-12-01', to: '2026-12-07' }, CATEGORY)).toBe(
      `/tr/analytics?from=2026-12-01&to=2026-12-07&category=${CATEGORY}`,
    );
  });

  it('değişim yönü ve oranı; önceki dönem yoksa tanımsız', () => {
    expect(changeOf(1250)).toEqual({ direction: 'up', rate: 0.125 });
    expect(changeOf(-5000)).toEqual({ direction: 'down', rate: 0.5 });
    expect(changeOf(0)).toEqual({ direction: 'flat', rate: 0 });
    expect(changeOf(null)).toBeNull();
  });

  it('eksen üst sınırı yuvarlak sayı', () => {
    expect(niceMax(0)).toBe(1);
    expect(niceMax(1)).toBe(1);
    expect(niceMax(3)).toBe(5);
    expect(niceMax(12)).toBe(20);
    expect(niceMax(480)).toBe(500);
    expect(niceMax(501)).toBe(1000);
  });

  it('huni ve kırılım çubukları; küçük değer görünür kalır', () => {
    expect(funnelWidths([1000, 25, 1])).toEqual([100, 2.5, 1]);
    expect(funnelWidths([0, 3, 1])).toEqual([0, 0, 0]);
    expect(shareWidths([200, 50, 0, 1])).toEqual([100, 25, 0, 1]);
    expect(shareWidths([0, 0])).toEqual([0, 0]);
  });

  it('grafik serisi: veri yoksa boşluk, eksen tam sayı', () => {
    const day = (activeUsers: number | null, listings: number) =>
      ({ day: '2026-12-01', activeUsers, listings }) as never;
    const format = { day: () => '01.12.2026', number: (n: number) => `${n}`, noData: '—' };
    const active = trendOf([day(null, 1), day(3, 0)], (row) => row.activeUsers, format);
    expect(active.points.map((p) => p.text)).toEqual(['—', '3']);
    expect(active).toMatchObject({ max: 5, ticks: [{ value: 0 }, { value: 5, label: '5' }] });
    expect(trendOf([], (row) => row.listings, format)).toMatchObject({ max: 1, points: [] });
  });
});
