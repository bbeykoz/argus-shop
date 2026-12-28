import { describe, expect, it } from 'vitest';
import { getMarketConfig, marketConfigSchema, nextSellerLevel, sellerLevel } from './index.js';

const RULES = [
  { level: 'bronze', minSales: 5, minSuccessRate: 0, minRating: 0 },
  { level: 'silver', minSales: 25, minSuccessRate: 0.9, minRating: 4 },
  { level: 'gold', minSales: 100, minSuccessRate: 0.95, minRating: 4.5 },
] as const;
const record = (totalSales: number, successRate: number | null = 1, rating: number | null = 5) => ({
  totalSales,
  successRate,
  rating,
});

describe('sellerLevel', () => {
  it('koşulları sağlanan en yüksek basamak', () => {
    expect(sellerLevel(record(4), RULES)).toBeNull();
    expect(sellerLevel(record(5), RULES)).toBe('bronze');
    expect(sellerLevel(record(99), RULES)).toBe('silver');
    expect(sellerLevel(record(100), RULES)).toBe('gold');
  });

  it('oran ya da puan düşükse çok satış üst seviyeye yetmez', () => {
    expect(sellerLevel(record(500, 0.92), RULES)).toBe('silver');
    expect(sellerLevel(record(500, 1, 3.9), RULES)).toBe('bronze');
  });

  it('az veri (null) engel değil', () => {
    expect(sellerLevel(record(120, null, null), RULES)).toBe('gold');
  });
});

describe('nextSellerLevel', () => {
  it('kalan satış', () => {
    expect(nextSellerLevel(record(0, null, null), RULES)).toEqual({
      level: 'bronze',
      minSales: 5,
      missingSales: 5,
      successRate: null,
      rating: null,
    });
    expect(nextSellerLevel(record(30), RULES)).toMatchObject({ level: 'gold', missingSales: 70 });
  });

  it('satış yeter ama oran ve puan eksik: hedefleri verir', () => {
    expect(nextSellerLevel(record(200, 0.93, 4.2), RULES)).toEqual({
      level: 'gold',
      minSales: 100,
      missingSales: 0,
      successRate: 0.95,
      rating: 4.5,
    });
  });

  it('en üstte null', () => {
    expect(nextSellerLevel(record(100), RULES)).toBeNull();
  });
});

describe('sellerLevels ayarı', () => {
  it('iki markette de dört basamak var', () => {
    for (const market of ['TR', 'BG'] as const) {
      expect(getMarketConfig(market).sellerLevels.map((rule) => rule.level)).toEqual([
        'bronze',
        'silver',
        'gold',
        'diamond',
      ]);
    }
  });

  it('basamaklar bronzdan elmasa sıralı ve giderek zor olmalı', () => {
    const schema = marketConfigSchema.shape.sellerLevels;
    expect(schema.safeParse(RULES).success).toBe(true);
    expect(schema.safeParse([]).success).toBe(true);
    expect(schema.safeParse([RULES[1], RULES[0]]).success).toBe(false);
    expect(schema.safeParse([RULES[0], RULES[0]]).success).toBe(false);
    expect(schema.safeParse([RULES[0], { ...RULES[1], minSales: 5 }]).success).toBe(false);
    expect(schema.safeParse([RULES[1], { ...RULES[2], minRating: 3 }]).success).toBe(false);
  });
});
