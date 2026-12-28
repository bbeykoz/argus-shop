import { MARKETS } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { marketDefaults } from './markets.js';
import {
  isPropertyIndexCategory,
  PRICE_COMPARISONS,
  priceVerdict,
  PROPERTY_INDEX_CATEGORIES,
} from './price-insight.config.js';
import { priceInsightSchema } from './schema.js';
import { UNIT_PRICE } from './unit-price.config.js';

const LIMITS = {
  suspiciousBelowBps: 4_500,
  greatBelowBps: 1_500,
  goodBelowBps: 500,
  highAboveBps: 1_000,
};

describe('fiyat göstergesi', () => {
  it('ortancadan farka göre karar; sınır değeri ucuz ve pahalı tarafa dahildir', () => {
    const verdicts = [-6_000, -4_500, -4_499, -1_500, -500, -499, 0, 999, 1_000].map((d) =>
      priceVerdict(d, LIMITS),
    );
    expect(verdicts).toEqual([
      'suspicious',
      'suspicious',
      'great',
      'great',
      'good',
      'fair',
      'fair',
      'fair',
      'high',
    ]);
  });

  it('metrekare karşılaştırması yalnızca metrekare fiyatı olan kategoride', () => {
    for (const [key, comparison] of Object.entries(PRICE_COMPARISONS)) {
      expect(comparison.scopes.length, key).toBeGreaterThan(0);
      if (comparison.basis === 'AREA') expect(UNIT_PRICE.categories).toContain(key);
    }
  });

  it('eşikler ayrı ve sıralı olmalı; iki markette varsayılan geçerli', () => {
    for (const market of MARKETS) {
      const config = marketDefaults(market).priceInsight;
      expect(priceInsightSchema.safeParse(config).success).toBe(true);
      expect(priceInsightSchema.safeParse({ ...config, greatBelowBps: 100 }).success).toBe(false);
      expect(priceInsightSchema.safeParse({ ...config, suspiciousBelowBps: 600 }).success).toBe(
        false,
      );
    }
  });

  it('emlak endeksi yalnızca satılık ve kiralık konuttan; ikisinde de alan karşılaştırılabilir', () => {
    for (const key of Object.values(PROPERTY_INDEX_CATEGORIES)) {
      expect(isPropertyIndexCategory(key)).toBe(true);
      expect(PRICE_COMPARISONS[key]).toBeDefined();
    }
    expect(isPropertyIndexCategory('realEstate.land.sale')).toBe(false);
    expect(isPropertyIndexCategory(undefined)).toBe(false);
  });
});
