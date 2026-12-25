import { describe, expect, it } from 'vitest';
import { rangeLabel } from './range-label';

const km = { kind: 'number', unit: 'km' } as const;

describe('rangeLabel', () => {
  it('iki uç, tek uç ve eşit uçlar', () => {
    expect(rangeLabel({ min: 50_000, max: 100_000 }, km, 'tr')).toBe('50.000 – 100.000 km');
    expect(rangeLabel({ min: 150 }, { kind: 'number', unit: 'hp' }, 'tr')).toBe('≥ 150 hp');
    expect(rangeLabel({ max: 2022 }, { kind: 'number', unit: null }, 'tr')).toBe('≤ 2022');
    expect(rangeLabel({ min: 5, max: 5 }, km, 'tr')).toBe('5 km');
    expect(rangeLabel({}, km, 'tr')).toBeNull();
  });

  it('tutar para birimiyle', () => {
    const label = rangeLabel(
      { min: 10_000, max: 25_000 },
      { kind: 'money', currency: 'EUR' },
      'bg',
    );
    expect(label).toBe('100,00\u00a0€ – 250,00\u00a0€');
  });
});
