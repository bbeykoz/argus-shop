import { describe, expect, it } from 'vitest';
import type { DisplayAttribute } from './listing-api';
import { headlineSize, posterFacts, stripHostSize } from './poster';

const fact = (key: string, label = key): DisplayAttribute => ({
  key,
  type: 'SELECT',
  name: key,
  unit: null,
  value: key,
  label,
});

describe('ilan afişi', () => {
  it('en çok dört bilgi, tablo sütunu önce', () => {
    const attributes = ['gear', 'fuel', 'body', 'color', 'km', 'year'].map((key) => fact(key));
    expect(posterFacts('vehicles', attributes).map((a) => a.key)).toEqual([
      'year',
      'km',
      'color',
      'gear',
    ]);
    expect(posterFacts('vehicles', [])).toEqual([]);
  });

  it('uzun yazı küçülür', () => {
    expect(headlineSize('SATILIK')).toBe(16.8);
    expect(headlineSize('ПРОДАВА СЕ')).toBe(11.8);
    expect(headlineSize('RENT')).toBe(17);
  });

  it('kuponda uzun alan adı küçülür', () => {
    expect(stripHostSize('argus.com.tr')).toBe(1.35);
    expect(stripHostSize('tr.uzunalanadi12.com')).toBe(1.15);
  });
});
