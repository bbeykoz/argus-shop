import { describe, expect, it } from 'vitest';
import { changeOf, isQuiet, previousOf, summaryQuery, tipHref } from './seller-summary';

describe('satış özeti yardımcıları', () => {
  it('yalnızca 7, 30 ve 90 gün istenir', () => {
    expect(summaryQuery('7')).toBe('?days=7');
    expect(summaryQuery('90')).toBe('?days=90');
    expect(summaryQuery('12')).toBe('');
    expect(summaryQuery(undefined)).toBe('');
  });

  it('değişim yönü ve oranı; önceki dönem boşsa tanımsız', () => {
    expect(changeOf(1250)).toEqual({ direction: 'up', rate: 0.125 });
    expect(changeOf(-5000)).toEqual({ direction: 'down', rate: 0.5 });
    expect(changeOf(0)).toEqual({ direction: 'flat', rate: 0 });
    expect(changeOf(null)).toBeNull();
  });

  it('on kattan büyük artışta yüzde yerine önceki sayı', () => {
    expect(previousOf(31_601, 63_192_000)).toBe(5);
    expect(previousOf(110, 100_000)).toBe(10);
    expect(previousOf(109, 99_000)).toBeNull();
    expect(previousOf(5, -5_000)).toBeNull();
    expect(previousOf(5, null)).toBeNull();
  });

  it('öneri düzeltilecek yere götürür', () => {
    expect(tipHref('a', 'PHOTOS')).toMatchObject({ query: { step: 'photos' } });
    expect(tipHref('a', 'PRICE')).toMatchObject({ query: { step: 'price' } });
    expect(tipHref('a', 'PROMOTE').pathname).toBe('/account/listings/[id]/promote');
  });

  it('hareketsiz dönem', () => {
    const zero = { views: 0, favorites: 0, conversations: 0, orders: 0, netMinor: 0 };
    expect(isQuiet(zero)).toBe(true);
    expect(isQuiet({ ...zero, favorites: 1 })).toBe(false);
  });
});
