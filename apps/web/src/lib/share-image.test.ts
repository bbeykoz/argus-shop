import { describe, expect, it } from 'vitest';
import { parseShareImage, shareImagePath, shareTitleSize, type ShareTarget } from './share-image';

describe('paylaşım görselinin adresi', () => {
  it.each<ShareTarget>([
    { kind: 'home' },
    { kind: 'deals' },
    { kind: 'property-index' },
    { kind: 'world', id: 'games' },
    { kind: 'category', key: 'realEstate.housing.sale' },
  ])('$kind: yazılan adres geri okunur', (target) => {
    const [path] = shareImagePath('bg', target).split('?');
    const [, , locale, image] = path!.split('/');
    expect(parseShareImage(locale!, image!)).toEqual({ locale: 'bg', target });
  });

  it('tanınmayan dil, konu ve biçim reddedilir', () => {
    expect(parseShareImage('de', 'home.png')).toBeNull();
    expect(parseShareImage('tr', 'home.jpg')).toBeNull();
    expect(parseShareImage('tr', 'world-unknown.png')).toBeNull();
    expect(parseShareImage('tr', 'category-.png')).toBeNull();
    expect(parseShareImage('tr', 'category-a b.png')).toBeNull();
    expect(parseShareImage('tr', `category-${'a'.repeat(200)}.png`)).toBeNull();
    expect(parseShareImage('tr', 'Bedava para.png')).toBeNull();
  });

  it('uzun başlık küçülür', () => {
    expect(shareTitleSize('Otomobil')).toBeGreaterThan(shareTitleSize('Haftanın fırsatları'));
    expect(shareTitleSize('Haftanın fırsatları')).toBeGreaterThan(
      shareTitleSize('Аксесоари за мобилни телефони и таблети'),
    );
  });
});
