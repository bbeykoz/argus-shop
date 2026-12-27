import { marketDefaults, type HeroSlide } from '@argus/config';
import { describe, expect, it } from 'vitest';
import { shownSlides } from './hero';

const text = (title: string) => ({ title, body: 'Metin', cta: 'Git' });
const builtIn = (id: string) => text(`hazır ${id}`);
const defaults = marketDefaults('TR').homeHero;
const own = (texts: Partial<HeroSlide['texts']>, order = 1): HeroSlide => ({
  id: 'bahar',
  enabled: true,
  order,
  theme: 'forest',
  target: 'STORES',
  path: null,
  texts: { tr: null, bg: null, en: null, ...texts },
});
const titles = (slides: readonly HeroSlide[], locale: 'tr' | 'bg' | 'en' = 'tr') =>
  shownSlides({ ...defaults, slides: [...slides] }, locale, 'tr', builtIn).map((s) => s.text.title);

describe('shownSlides', () => {
  it('açık afişleri sırasıyla, hazır metniyle verir', () => {
    const slides = defaults.slides.map((s) =>
      s.id === 'games' ? { ...s, enabled: false } : s.id === 'safety' ? { ...s, order: 1 } : s,
    );
    expect(titles(slides)).toEqual([
      'hazır deals',
      'hazır safety',
      'hazır classifieds',
      'hazır sell',
    ]);
  });

  it('kapalı afiş alanı boştur', () => {
    expect(shownSlides({ ...defaults, enabled: false }, 'tr', 'tr', builtIn)).toEqual([]);
  });

  it('panelde yazılan metin hazır metnin yerine geçer, yalnızca kendi dilinde', () => {
    const deals = { ...own({ tr: text('Panelden') }), id: 'deals' };
    expect(titles([deals])).toEqual(['Panelden']);
    expect(titles([deals], 'bg')).toEqual(['hazır deals']);
  });

  it('yeni afişte eksik dil varsayılan dile, o da yoksa yazılmış metne düşer', () => {
    expect(titles([own({ tr: text('TR'), en: text('EN') })], 'bg')).toEqual(['TR']);
    expect(titles([own({ bg: text('BG') })], 'en')).toEqual(['BG']);
    expect(titles([own({})])).toEqual([]);
  });
});
