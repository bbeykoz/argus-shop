import { describe, expect, it } from 'vitest';
import {
  barHeights,
  commandView,
  isFinanceIdOf,
  issueView,
  rangeQuery,
  rateOf,
  withdrawalView,
} from './finance';

const ID = '0193a5b2-7c1e-7f00-8a00-0123456789ab';

describe('finans yardımcıları', () => {
  it('görünüm seçimi bilinmeyen değerde ilk görünüm', () => {
    expect(withdrawalView('FAILED')).toBe('FAILED');
    expect(withdrawalView('PAID')).toBe('REVIEW');
    expect(commandView(undefined)).toBe('FAILED');
    expect(commandView('RESOLVED')).toBe('RESOLVED');
    expect(issueView('resolved')).toBe('resolved');
    expect(issueView(['open'])).toBe('open');
  });

  it('kimlik bu markete ait olmalı', () => {
    expect(isFinanceIdOf(`tr_${ID}`, 'TR')).toBe(true);
    expect(isFinanceIdOf(`bg_${ID}`, 'TR')).toBe(false);
    expect(isFinanceIdOf('../x', 'TR')).toBe(false);
  });

  it('dönem sorgusu yalnızca ISO tarih', () => {
    expect(rangeQuery({ from: '2026-12-01', to: '2026-12-11' })).toBe(
      '?from=2026-12-01&to=2026-12-11',
    );
    expect(rangeQuery({ from: '01.12.2026', to: ['2026-12-11'] })).toBe('');
    expect(rangeQuery({ to: '2026-12-11', other: 'x' })).toBe('?to=2026-12-11');
  });

  it('oran ve sütun yükseklikleri', () => {
    expect(rateOf(250)).toBe(0.025);
    expect(rateOf(null)).toBeNull();
    expect(barHeights([0, 0])).toEqual([0, 0]);
    expect(barHeights([100, 50, 1, 0, -5])).toEqual([100, 50, 2, 0, 0]);
  });
});
