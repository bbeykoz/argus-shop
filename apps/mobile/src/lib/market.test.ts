import { marketLocales, resolveLocale, suggestMarket } from './market';

describe('suggestMarket', () => {
  it('cihaz bölgesi bir market ise onu önerir', () => {
    expect(suggestMarket(['bg'])).toBe('BG');
    expect(suggestMarket([null, 'DE', 'TR'])).toBe('TR');
  });

  it('eşleşme yoksa yapılandırmadaki ilk marketi önerir', () => {
    expect(suggestMarket(['DE', undefined])).toBe('TR');
    expect(suggestMarket([])).toBe('TR');
  });
});

describe('resolveLocale', () => {
  it('seçilen dil marketçe destekleniyorsa onu kullanır', () => {
    expect(resolveLocale('BG', 'tr', ['bg-BG'])).toBe('tr');
  });

  it('seçim yoksa cihaz dillerinden desteklenen ilkini, o da yoksa varsayılanı seçer', () => {
    expect(resolveLocale('TR', null, ['de-DE', 'en-US'])).toBe('en');
    expect(resolveLocale('BG', null, ['de-DE'])).toBe('bg');
  });

  it('market dillerini yapılandırmadan okur', () => {
    expect(marketLocales('TR')).toContain('tr');
    expect(marketLocales('BG')[0]).toBe('bg');
  });
});
