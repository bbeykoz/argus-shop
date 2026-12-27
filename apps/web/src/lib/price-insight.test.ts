import { describe, expect, it } from 'vitest';
import { gaugePosition } from './price-insight';

const LIMITS = {
  suspiciousBelowBps: 4_500,
  greatBelowBps: 1_500,
  goodBelowBps: 500,
  highAboveBps: 1_000,
};

describe('fiyat göstergesinin iğnesi', () => {
  it('eşikler bölüm sınırlarına düşer', () => {
    expect(gaugePosition(-1_500, LIMITS)).toBe(25);
    expect(gaugePosition(-500, LIMITS)).toBe(50);
    expect(gaugePosition(1_000, LIMITS)).toBe(75);
    expect(gaugePosition(-1_000, LIMITS)).toBe(37.5);
    expect(gaugePosition(250, LIMITS)).toBe(62.5);
  });

  it('çok ucuz ve çok pahalıda ölçeğin içinde kalır', () => {
    expect(gaugePosition(-9_000, LIMITS)).toBe(2);
    expect(gaugePosition(90_000, LIMITS)).toBe(98);
  });
});
