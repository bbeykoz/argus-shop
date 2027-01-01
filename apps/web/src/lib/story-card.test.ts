import { describe, expect, it } from 'vitest';
import {
  dropPercent,
  parseStory,
  storyPath,
  storyPriceSize,
  storyText,
  storyTitleSize,
} from './story-card';

const ID = '0193a5b2-7c1e-7f00-8a00-000000000001';

describe('hikâye kartı', () => {
  it('adres: yazılan geri okunur, tanınmayan reddedilir', () => {
    expect(storyPath('bg', ID)).toBe(`/share/bg/story/${ID}.png`);
    expect(parseStory('bg', `${ID}.png`)).toEqual({ locale: 'bg', listingId: ID });
    expect(parseStory('de', `${ID}.png`)).toBeNull();
    expect(parseStory('tr', ID)).toBeNull();
    expect(parseStory('tr', '../secret.png')).toBeNull();
    expect(parseStory('tr', `${ID.toUpperCase()}.png`)).toBeNull();
  });

  it('yazı tipinde olmayan karakter atılır; Türkçe, Bulgarca ve tutar kalır', () => {
    expect(storyText('🔥 Çok temiz  Şile evi 🚗')).toBe('Çok temiz Şile evi');
    expect(storyText('Апартамент – Варна №5')).toBe('Апартамент – Варна №5');
    expect(storyText('₺1.250.000')).toBe('₺1.250.000');
    expect(storyText('1\u202f234,56\u00a0€')).toBe('1 234,56 €');
    expect(storyText('汽车 ياسمين')).toBe('');
  });

  it('uzun başlık ve tutar küçülür', () => {
    expect(storyTitleSize('a'.repeat(20))).toBeGreaterThan(storyTitleSize('a'.repeat(40)));
    expect(storyTitleSize('a'.repeat(40))).toBeGreaterThan(storyTitleSize('a'.repeat(90)));
    expect(storyPriceSize('₺850')).toBeGreaterThan(storyPriceSize('₺125.000.000,00'));
  });

  it('indirim yüzdesi aşağı yuvarlanır; zam ve küçük fark gösterilmez', () => {
    const money = (amountMinor: number) => ({ amountMinor });
    expect(dropPercent(money(8_750), money(10_000))).toBe(12);
    expect(dropPercent(money(9_999), money(10_000))).toBeNull();
    expect(dropPercent(money(11_000), money(10_000))).toBeNull();
    expect(dropPercent(money(1), null)).toBeNull();
    expect(dropPercent(null, money(1))).toBeNull();
  });
});
