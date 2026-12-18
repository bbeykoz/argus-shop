import { describe, expect, it } from 'vitest';
import {
  isDay,
  localDay,
  presetRange,
  sum,
  transparencyHref,
  transparencyQuery,
} from './transparency';

describe('şeffaflık raporu yardımcıları (ADR-0065)', () => {
  it('yarıyıl ve yıl kısayolları', () => {
    expect(presetRange('thisHalf', '2027-03-10')).toEqual({ from: '2027-01-01', to: '2027-03-10' });
    expect(presetRange('thisHalf', '2027-09-01')).toEqual({ from: '2027-07-01', to: '2027-09-01' });
    expect(presetRange('lastHalf', '2027-03-10')).toEqual({ from: '2026-07-01', to: '2026-12-31' });
    expect(presetRange('lastHalf', '2027-09-01')).toEqual({ from: '2027-01-01', to: '2027-06-30' });
    expect(presetRange('thisYear', '2027-09-01')).toEqual({ from: '2027-01-01', to: '2027-09-01' });
    expect(presetRange('lastYear', '2027-09-01')).toEqual({ from: '2026-01-01', to: '2026-12-31' });
  });

  it('sorgu yalnızca geçerli günleri taşır', () => {
    expect(transparencyQuery({ from: '2027-01-01', to: '2027-06-30', x: 'y' })).toBe(
      '?from=2027-01-01&to=2027-06-30',
    );
    expect(transparencyQuery({ from: '2027-1-1', to: ['2027-06-30'] })).toBe('');
    expect(transparencyQuery({})).toBe('');
    expect(isDay('2027-02-30')).toBe(true);
    expect(isDay('2027-13-01')).toBe(false);
    expect(transparencyHref('/tr/transparency', { from: '2027-01-01', to: '2027-06-30' })).toBe(
      '/tr/transparency?from=2027-01-01&to=2027-06-30',
    );
  });

  it('yerel gün ve toplam', () => {
    // İstanbul'da gece yarısını geçmiş, UTC'de önceki gün.
    expect(localDay(new Date('2026-12-31T22:30:00Z'), 'Europe/Istanbul')).toBe('2027-01-01');
    expect(localDay(new Date('2026-12-31T22:30:00Z'), 'UTC')).toBe('2026-12-31');
    expect(sum([1, 2, 3])).toBe(6);
    expect(sum([])).toBe(0);
  });
});
