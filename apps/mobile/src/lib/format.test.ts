import i18n from '../i18n';
import type { DisplayAttribute } from './api/listing-types';
import { attributeText, dateText, droppedFrom, placeText, priceText, ratingText } from './format';

const attr = (overrides: Partial<DisplayAttribute>): DisplayAttribute => ({
  key: 'k',
  type: 'TEXT',
  name: 'Ad',
  unit: null,
  value: '',
  label: null,
  ...overrides,
});

describe('biçimlendirme', () => {
  beforeAll(async () => {
    await i18n.changeLanguage('tr');
  });

  it('fiyatı market para birimi ve dil biçimiyle yazar', () => {
    expect(priceText({ amountMinor: 123_456, currency: 'TRY' }, 'tr')).toMatch(/1\.234,56/);
    expect(priceText({ amountMinor: 12_345_678, currency: 'EUR' }, 'bg')).toMatch(/123\s456,78/);
    expect(priceText(null, 'tr')).toBeNull();
  });

  it('fiyat düşüşünü yalnızca aynı para biriminde ve daha yüksek eski fiyatta gösterir', () => {
    const now = { amountMinor: 900, currency: 'TRY' } as const;
    expect(droppedFrom(now, { amountMinor: 1000, currency: 'TRY' })).toEqual({
      amountMinor: 1000,
      currency: 'TRY',
    });
    expect(droppedFrom(now, { amountMinor: 800, currency: 'TRY' })).toBeNull();
    expect(droppedFrom(now, { amountMinor: 1000, currency: 'EUR' })).toBeNull();
    expect(droppedFrom(null, { amountMinor: 1000, currency: 'TRY' })).toBeNull();
  });

  it('yer adlarını birleştirir', () => {
    expect(placeText(['Kadıköy', '', 'İstanbul'])).toBe('Kadıköy, İstanbul');
  });

  it('özellik değerini yazar', () => {
    expect(attributeText(attr({ value: 'renault', label: 'Renault' }), 'tr', i18n.t)).toBe(
      'Renault',
    );
    expect(attributeText(attr({ value: true, type: 'BOOLEAN' }), 'tr', i18n.t)).toBe('Evet');
    expect(attributeText(attr({ value: false, type: 'BOOLEAN' }), 'tr', i18n.t)).toBe('Hayır');
    expect(attributeText(attr({ value: ['a', 'b'] }), 'tr', i18n.t)).toBe('a, b');
    expect(attributeText(attr({ value: 125000, unit: 'km' }), 'tr', i18n.t)).toBe('125.000 km');
    expect(attributeText(attr({ value: 3 }), 'en', i18n.t)).toBe('3');
    expect(attributeText(attr({ value: '120', unit: 'm²' }), 'tr', i18n.t)).toBe('120 m²');
    expect(attributeText(attr({ value: 'düz' }), 'tr', i18n.t)).toBe('düz');
  });

  it('puanı dilin ondalık ayırıcısıyla, tarihi gg.aa.yyyy yazar', () => {
    expect(ratingText(4.46, 'tr')).toBe('4,5');
    expect(ratingText(4, 'en')).toBe('4.0');
    expect(dateText('2026-03-05T22:30:00.000Z', 'tr', 'TR')).toBe('06.03.2026');
  });
});
