import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Mağaza metinlerinin uzunluk sınırları (ADR-0084). Sınırlar mağazaların kendi kuralları:
 * App Store ad/alt başlık 30, anahtar kelimeler (virgüllerle) 100, açıklama 4000;
 * Google Play başlık 30, kısa açıklama 80, uzun açıklama 4000, sürüm notu 500.
 */
const STORE = join(__dirname, '../../store');
const read = (path: string) => readFileSync(join(STORE, path), 'utf8').trim();
const length = (text: string) => [...text].length;

interface AppleInfo {
  readonly title: string;
  readonly subtitle: string;
  readonly description: string;
  readonly keywords: readonly string[];
  readonly releaseNotes: string;
}

const apple = JSON.parse(read('store.config.json')) as {
  apple: { info: Record<string, AppleInfo>; advisory: Record<string, unknown> };
};

describe('App Store metinleri', () => {
  it.each(Object.entries(apple.apple.info))('%s sınırları aşmaz', (_, info) => {
    expect(length(info.title)).toBeLessThanOrEqual(30);
    expect(length(info.subtitle)).toBeLessThanOrEqual(30);
    expect(length(info.keywords.join(','))).toBeLessThanOrEqual(100);
    expect(length(info.description)).toBeLessThanOrEqual(4000);
    expect(length(info.releaseNotes)).toBeLessThanOrEqual(4000);
    expect(info.description).not.toBe('');
  });

  it('Türkçe ve İngilizce sayfa var (App Store Bulgarca sayfa desteklemiyor)', () => {
    expect(Object.keys(apple.apple.info).sort()).toEqual(['en-US', 'tr']);
  });

  it('yaş sınırı yetişkin ve web erişimi kısıtlı', () => {
    expect(apple.apple.advisory).toMatchObject({
      seventeenPlus: true,
      unrestrictedWebAccess: false,
    });
  });
});

describe('Google Play metinleri', () => {
  const locales = readdirSync(join(STORE, 'play')).sort();

  it('üç dil var', () => {
    expect(locales).toEqual(['bg', 'en-US', 'tr-TR']);
  });

  it.each(locales)('%s sınırları aşmaz', (locale) => {
    expect(length(read(`play/${locale}/title.txt`))).toBeLessThanOrEqual(30);
    expect(length(read(`play/${locale}/short_description.txt`))).toBeLessThanOrEqual(80);
    expect(length(read(`play/${locale}/full_description.txt`))).toBeLessThanOrEqual(4000);
    expect(length(read(`play/${locale}/changelogs/default.txt`))).toBeLessThanOrEqual(500);
  });
});
