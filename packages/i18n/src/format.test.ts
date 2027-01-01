import { money } from '@argus/types';
import { describe, expect, it } from 'vitest';
import {
  currencySymbol,
  deliveryParts,
  formatAmountInput,
  formatCount,
  formatMoneyCompact,
  formatDate,
  formatDateTime,
  formatMoney,
  formatNumber,
  formatNumberInput,
  formatPrice,
  parseAmountInput,
  parseNumberInput,
} from './format.js';
import { createTranslator, MissingTranslationError } from './translate.js';

// Intl çıktısında boşluklar NBSP (U+00A0) / dar NBSP (U+202F) olabilir; karşılaştırma için
// normal boşluğa çeviriyoruz.
const plain = (s: string) => s.replace(/[\u00A0\u202F]/g, ' ');

describe('formatMoney (CLDR / Intl çıktısı)', () => {
  it('TR: Türk lirası, nokta binlik, virgül ondalık', () => {
    expect(plain(formatMoney(money(123_456, 'TRY'), 'tr'))).toBe('₺1.234,56');
  });

  it('BG: avro, boşluk binlik, virgül ondalık, sembol sonda', () => {
    expect(plain(formatMoney(money(1_234_567, 'EUR'), 'bg'))).toBe('12 345,67 €');
    // CLDR'de bg için minimumGroupingDigits = 2: dört basamaklı sayılar gruplanmaz.
    expect(plain(formatMoney(money(123_456, 'EUR'), 'bg'))).toBe('1234,56 €');
  });

  it('BG marketinde Türkçe arayüz: para birimi EUR kalır, ayırıcılar Türkçe', () => {
    expect(plain(formatMoney(money(123_456, 'EUR'), 'tr'))).toBe('€1.234,56');
  });

  it('İngilizce', () => {
    expect(plain(formatMoney(money(123_456, 'EUR'), 'en'))).toBe('€1,234.56');
  });

  it('kuruşları doğru gösterir', () => {
    expect(plain(formatMoney(money(5, 'TRY'), 'tr'))).toBe('₺0,05');
  });
});

describe('formatMoney tam tutarda', () => {
  const plain = (text: string) => text.replace(/\s/g, ' ');

  it('istenirse sıfır kuruşu yazmaz, kuruş varsa yazar', () => {
    const whole = { amountMinor: 5_960_000, currency: 'TRY' } as const;
    expect(formatMoney(whole, 'tr')).toBe('₺59.600,00');
    expect(formatMoney(whole, 'tr', { trimZeros: true })).toBe('₺59.600');
    expect(formatMoney({ amountMinor: 1_250, currency: 'TRY' }, 'tr', { trimZeros: true })).toBe(
      '₺12,50',
    );
    expect(
      plain(formatMoney({ amountMinor: 125_000, currency: 'EUR' }, 'bg', { trimZeros: true })),
    ).not.toContain(',00');
  });
});

describe('formatPrice', () => {
  it('vitrinde tam tutar küsuratsız, kuruşlu tutar olduğu gibi', () => {
    expect(formatPrice({ amountMinor: 5_960_000, currency: 'TRY' }, 'tr')).toBe('₺59.600');
    expect(formatPrice({ amountMinor: 19_990, currency: 'TRY' }, 'tr')).toBe('₺199,90');
  });
});

describe('formatMoneyCompact', () => {
  it('dar yerde kısa tutar: haritadaki baloncuk', () => {
    expect(plain(formatMoneyCompact(money(125_000_000, 'TRY'), 'tr'))).toBe('₺1,3 Mn');
    expect(plain(formatMoneyCompact(money(2_500_000, 'TRY'), 'tr'))).toBe('₺25 B');
    expect(plain(formatMoneyCompact(money(45_000, 'EUR'), 'bg'))).toBe('450 €');
    expect(plain(formatMoneyCompact(money(12_500_000, 'EUR'), 'en'))).toBe('€125k');
  });
});

describe('formatCount', () => {
  it('sayım metinlerdeki "1.852 ilan" ile aynı yazılır (yıl gibi değil)', () => {
    expect(plain(formatCount(1852, 'tr'))).toBe('1.852');
    expect(plain(formatCount(1852, 'en'))).toBe('1,852');
    expect(plain(formatCount(1852, 'bg'))).toBe('1852');
    expect(plain(formatCount(38710, 'bg'))).toBe('38 710');
  });
});

describe('formatNumber', () => {
  it('dile göre ayırıcı kullanır', () => {
    expect(plain(formatNumber(1234567.5, 'tr'))).toBe('1.234.567,5');
    expect(plain(formatNumber(1234567.5, 'bg'))).toBe('1 234 567,5');
  });

  it('dört basamaklı sayılar gruplanmaz (yıl 2.019 diye görünmez)', () => {
    expect(formatNumber(2019, 'tr')).toBe('2019');
    expect(formatNumber(2019, 'en')).toBe('2019');
    expect(formatNumber(84500, 'tr')).toBe('84.500');
  });
});

describe('sayı alanı', () => {
  it('forma binlik ayırıcısız, dilin ondalığıyla yazılır', () => {
    expect(formatNumberInput(84500, 'tr')).toBe('84500');
    expect(formatNumberInput(1.25, 'tr')).toBe('1,25');
    expect(formatNumberInput(1.25, 'en')).toBe('1.25');
  });

  it('dilin ayırıcılarıyla okunur', () => {
    expect(parseNumberInput('84.500', 'tr')).toBe(84_500);
    expect(parseNumberInput('1.234.567,5', 'tr')).toBe(1_234_567.5);
    expect(parseNumberInput('84,5', 'tr')).toBe(84.5);
    expect(parseNumberInput('84.5', 'tr')).toBe(84.5);
    expect(parseNumberInput('84 500', 'bg')).toBe(84_500);
    expect(parseNumberInput('84\u00A0500,25', 'bg')).toBe(84_500.25);
    expect(parseNumberInput('1,500', 'en')).toBe(1500);
    expect(parseNumberInput('84.5', 'en')).toBe(84.5);
    expect(parseNumberInput('2019', 'tr')).toBe(2019);
    expect(parseNumberInput('-12,5', 'tr')).toBe(-12.5);
    expect(parseNumberInput('0.153', 'tr')).toBe(0.153);
    expect(parseNumberInput('0,153', 'en')).toBe(0.153);
  });

  it('anlaşılmayan giriş tahmin edilmez', () => {
    expect(parseNumberInput('', 'tr')).toBeNull();
    expect(parseNumberInput('çok', 'tr')).toBeNull();
    expect(parseNumberInput('1.23.4', 'tr')).toBeNull();
    expect(parseNumberInput('12,5,1', 'tr')).toBeNull();
    expect(parseNumberInput('1,2a', 'tr')).toBeNull();
  });
});

describe('formatDate', () => {
  // 31.12.2026 22:30 UTC → İstanbul'da 01.01.2027, Sofya'da 01.01.2027 00:30
  const date = new Date('2026-12-31T22:30:00Z');

  it('TR: gg.aa.yyyy, İstanbul saat dilimi', () => {
    expect(formatDate(date, 'tr', 'Europe/Istanbul')).toBe('01.01.2027');
  });

  it('BG: gg.aa.yyyy + "г." eki (CLDR), Sofya saat dilimi', () => {
    expect(plain(formatDate(date, 'bg', 'Europe/Sofia'))).toBe('01.01.2027 г.');
  });

  it('saat dilimi gün değişimini etkiler', () => {
    expect(formatDate(date, 'tr', 'UTC')).toBe('31.12.2026');
  });

  it('EN: gün önce (en-GB)', () => {
    expect(formatDate(date, 'en', 'Europe/Istanbul')).toBe('01/01/2027');
  });
});

describe('createTranslator', () => {
  it('ICU argümanlarını doldurur', () => {
    expect(createTranslator('tr')('common.hello', { market: 'Türkiye' })).toBe(
      'Merhaba dünya! Türkiye pazarına hoş geldin.',
    );
    expect(createTranslator('bg')('common.hello', { market: 'България' })).toBe(
      'Здравей, свят! Добре дошъл на пазара България.',
    );
  });

  it('çoğul eklerini dile göre seçer', () => {
    const bg = createTranslator('bg');
    expect(bg('common.listingCount', { count: 0 })).toBe('Все още няма обяви');
    expect(bg('common.listingCount', { count: 1 })).toBe('1 обява');
    expect(plain(bg('common.listingCount', { count: 1500 }))).toBe('1500 обяви');
    expect(createTranslator('en')('common.listingCount', { count: 2 })).toBe('2 listings');
  });

  it('iç içe anahtarları çözer', () => {
    expect(createTranslator('en')('common.market.BG')).toBe('Bulgaria');
  });

  it('eksik anahtarda hata fırlatır', () => {
    // @ts-expect-error — bilinçli olarak geçersiz anahtar
    expect(() => createTranslator('tr')('common.yok')).toThrow(MissingTranslationError);
    // @ts-expect-error — nesne düğümü metin değildir
    expect(() => createTranslator('tr')('common.market')).toThrow(MissingTranslationError);
  });
});

describe('formatDateTime', () => {
  it('24 saat düzeninde, market saat diliminde', () => {
    const date = new Date('2026-12-07T13:05:00Z');
    expect(formatDateTime(date, 'tr', 'Europe/Istanbul')).toBe('07.12.2026 16:05');
    expect(formatDateTime(date, 'bg', 'Europe/Sofia')).toMatch(/^07\.12\.2026.*15:05/);
  });
});

describe('tutar girişi', () => {
  it('dilin ayırıcılarıyla en küçük birime çevirir', () => {
    expect(parseAmountInput('1.250,50', 'TRY', 'tr')).toBe(125_050);
    expect(parseAmountInput('1250', 'TRY', 'tr')).toBe(125_000);
    expect(parseAmountInput('₺ 1.250', 'TRY', 'tr')).toBe(125_000);
    expect(parseAmountInput('1.250.000 TL', 'TRY', 'tr')).toBe(125_000_000);
    expect(parseAmountInput('1 250,5 €', 'EUR', 'bg')).toBe(125_050);
    expect(parseAmountInput('1\u00A0250,50', 'EUR', 'bg')).toBe(125_050);
    expect(parseAmountInput('1,250.50', 'EUR', 'en')).toBe(125_050);
    expect(parseAmountInput('0,05', 'TRY', 'tr')).toBe(5);
  });

  it('diğer ayırıcı tek ve kısa kuyrukla gelirse ondalıktır', () => {
    expect(parseAmountInput('12.50', 'TRY', 'tr')).toBe(1250);
    expect(parseAmountInput('12,5', 'EUR', 'en')).toBe(1250);
    // Üç basamaklı kuyruk binlik ayırıcıdır.
    expect(parseAmountInput('1.250', 'TRY', 'tr')).toBe(125_000);
    expect(parseAmountInput('1,250', 'EUR', 'en')).toBe(125_000);
  });

  it('anlaşılmayan girişi reddeder', () => {
    for (const text of [
      '',
      'abc',
      '-5',
      '12,345',
      '1.25.0',
      '1,2,3',
      ',50',
      '1.2345,6',
      '12,5,0',
    ]) {
      expect(parseAmountInput(text, 'TRY', 'tr'), text).toBeNull();
    }
    expect(parseAmountInput('9'.repeat(20), 'TRY', 'tr')).toBeNull();
  });

  it('alanı doldurma ve sembol', () => {
    const plainText = (s: string) => s.replace(/[\u00A0\u202F]/g, ' ');
    expect(formatAmountInput(125_000, 'TRY', 'tr')).toBe('1.250');
    expect(formatAmountInput(125_050, 'TRY', 'tr')).toBe('1.250,50');
    expect(plainText(formatAmountInput(1_234_550, 'EUR', 'bg'))).toBe('12 345,50');
    expect(currencySymbol('TRY', 'tr')).toBe('₺');
    expect(currencySymbol('EUR', 'bg')).toBe('€');
  });
});

describe('deliveryParts', () => {
  it.each([
    [0, 'seconds', 1],
    [38, 'seconds', 38],
    [120, 'minutes', 2],
    [89 * 60, 'minutes', 89],
    [5400, 'hours', 2],
    [47 * 3600, 'hours', 47],
    [3 * 86_400, 'days', 3],
  ])('%i saniye', (seconds, unit, value) => {
    expect(deliveryParts(seconds)).toEqual({ unit, value });
  });
});
