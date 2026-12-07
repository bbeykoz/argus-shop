import { describe, expect, it } from 'vitest';
import { isLocale, LOCALE_TAGS, toLocale } from './locale.js';
import { isMarket } from './market.js';

describe('locale', () => {
  it('BCP 47 etiketlerini kısa koda indirger', () => {
    expect(toLocale('tr-TR')).toBe('tr');
    expect(toLocale('BG_bg')).toBe('bg');
    expect(toLocale(' en-US ')).toBe('en');
    expect(toLocale('de-DE')).toBeUndefined();
  });

  it('desteklenen dilleri tanır', () => {
    expect(isLocale('bg')).toBe(true);
    expect(isLocale('ru')).toBe(false);
    expect(LOCALE_TAGS.bg).toBe('bg-BG');
  });

  it('desteklenen marketleri tanır', () => {
    expect(isMarket('TR')).toBe(true);
    expect(isMarket('tr')).toBe(false);
  });
});
