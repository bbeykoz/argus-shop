import { money } from '@argus/types';
import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatMoney, formatNumber } from './format.js';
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

describe('formatNumber', () => {
  it('dile göre ayırıcı kullanır', () => {
    expect(plain(formatNumber(1234567.5, 'tr'))).toBe('1.234.567,5');
    expect(plain(formatNumber(1234567.5, 'bg'))).toBe('1 234 567,5');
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
