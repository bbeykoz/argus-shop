import { describe, expect, it } from 'vitest';
import {
  activeKey,
  ancestorAt,
  changeBp,
  daysOf,
  monthKeys,
  previousRange,
  rangeLength,
  rateBp,
  resolveRange,
  viewsKey,
} from './analytics-rules.js';

const NOW = new Date('2026-12-16T22:30:00Z'); // İstanbul'da 17.12 01:30, Sofya'da 17.12 00:30
const TZ = 'Europe/Istanbul';
const CONFIG = { defaultRangeDays: 30, maxRangeDays: 90 };

describe('analitik dönemi', () => {
  it('varsayılan son 30 gün, marketin yerel bugünü dahil', () => {
    expect(resolveRange({}, CONFIG, TZ, NOW)).toEqual({ from: '2026-11-18', to: '2026-12-17' });
    expect(resolveRange({}, { ...CONFIG, defaultRangeDays: 7 }, TZ, NOW)).toEqual({
      from: '2026-12-11',
      to: '2026-12-17',
    });
  });

  it('ters, gelecek, geçersiz ve çok uzun aralık düzeltilir', () => {
    expect(resolveRange({ from: '2026-12-10', to: '2026-12-01' }, CONFIG, TZ, NOW)).toEqual({
      from: '2026-12-01',
      to: '2026-12-10',
    });
    expect(resolveRange({ from: '2026-12-01', to: '2027-01-05' }, CONFIG, TZ, NOW).to).toBe(
      '2026-12-17',
    );
    expect(resolveRange({ from: 'dün', to: 5 }, CONFIG, TZ, NOW)).toEqual({
      from: '2026-11-18',
      to: '2026-12-17',
    });
    expect(resolveRange({ from: '2026-01-01', to: '2026-12-01' }, CONFIG, TZ, NOW)).toEqual({
      from: '2026-09-03',
      to: '2026-12-01',
    });
  });

  it('önceki eşit dönem ve günler', () => {
    const range = { from: '2026-12-01', to: '2026-12-07' };
    expect(rangeLength(range)).toBe(7);
    expect(previousRange(range)).toEqual({ from: '2026-11-24', to: '2026-11-30' });
    expect(daysOf({ from: '2026-12-30', to: '2027-01-02' })).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });
});

describe('analitik hesapları', () => {
  it('oran ve değişim baz puan; payda sıfırsa tanımsız', () => {
    expect(rateBp(25, 1000)).toBe(250);
    expect(rateBp(1, 0)).toBeNull();
    expect(changeBp(150, 100)).toBe(5000);
    expect(changeBp(50, 100)).toBe(-5000);
    expect(changeBp(10, 0)).toBeNull();
  });

  it('materyalize yoldan istenen derinlikteki ata', () => {
    expect(ancestorAt('/a/b/c/', 0)).toBe('a');
    expect(ancestorAt('/a/b/c/', 2)).toBe('c');
    expect(ancestorAt('/a/', 1)).toBeNull();
  });

  it('anahtarlar market ve güne göre; aylık pencere 30 gün', () => {
    expect(activeKey('TR', '2026-12-17')).toBe('analytics:tr:active:2026-12-17');
    expect(viewsKey('BG', '2026-12-17')).toBe('analytics:bg:views:2026-12-17');
    const keys = monthKeys('TR', '2026-12-17');
    expect(keys).toHaveLength(30);
    expect(keys.at(-1)).toBe('analytics:tr:active:2026-11-18');
  });
});
