import { describe, expect, it } from 'vitest';
import { previewLocale, weekdayDate, weekParts } from './newsletter';

describe('bülten', () => {
  it('önizleme dili yalnızca marketin dillerinden', () => {
    expect(previewLocale('en', ['tr', 'en'], 'tr')).toBe('en');
    expect(previewLocale('bg', ['tr', 'en'], 'tr')).toBe('tr');
    expect(previewLocale(['en'], ['tr', 'en'], 'tr')).toBe('tr');
    expect(previewLocale(undefined, ['bg', 'tr'], 'bg')).toBe('bg');
  });

  it('hafta ve gün', () => {
    expect(weekParts('2026-W03')).toEqual({ year: '2026', week: 3 });
    expect(weekdayDate(1).getUTCDay()).toBe(1);
    expect(weekdayDate(7).getUTCDay()).toBe(0);
  });
});
