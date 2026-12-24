import { describe, expect, it } from 'vitest';
import { chartPoints, priceSteps } from './price-history';

const P = [
  { at: '2026-12-01T00:00:00.000Z', amountMinor: 1_000_000 },
  { at: '2026-12-11T00:00:00.000Z', amountMinor: 900_000 },
  { at: '2026-12-21T00:00:00.000Z', amountMinor: 950_000 },
];

describe('fiyat geçmişi', () => {
  it('noktalar zamana göre yatay, fiyata göre dikey; en yüksek üstte', () => {
    const points = chartPoints(P, { width: 300, height: 120, pad: 10 });
    expect(points.map((p) => p.x)).toEqual([10, 150, 290]);
    expect(points[0]!.y).toBe(10);
    expect(points[1]!.y).toBe(110);
    expect(points[2]!.y).toBe(60);
  });

  it('aynı fiyat ve aynı an: ortada düz çizgi, sıfıra bölme yok', () => {
    const flat = chartPoints(
      [
        { at: '2026-12-01T00:00:00.000Z', amountMinor: 5 },
        { at: '2026-12-01T00:00:00.000Z', amountMinor: 5 },
      ],
      { width: 100, height: 50, pad: 5 },
    );
    expect(flat).toEqual([
      { x: 5, y: 25 },
      { x: 95, y: 25 },
    ]);
  });

  it('adımlar: önceki fiyata göre yüzde değişim (baz puan)', () => {
    expect(priceSteps(P).map((s) => s.changeBasisPoints)).toEqual([null, -1000, 556]);
  });
});
