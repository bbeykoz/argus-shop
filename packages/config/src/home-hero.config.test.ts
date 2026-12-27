import { describe, expect, it } from 'vitest';
import { BUILT_IN_SLIDES, HERO_THEMES } from './home-hero.config.js';
import { marketDefaults } from './markets.js';
import { heroSlideSchema, homeHeroSchema, type HeroSlide } from './schema.js';
import { diffValue, mergeValue, sectionSchema } from './settings.js';

const TEXT = { title: 'Bahar indirimi', body: 'Bisikletlerde fiyatlar düştü.', cta: 'Göz at' };
const slide = (over: Partial<HeroSlide> = {}): HeroSlide => ({
  id: 'bahar',
  enabled: true,
  order: 9,
  theme: 'forest',
  target: 'STORES',
  path: null,
  texts: { tr: TEXT, bg: null, en: null },
  ...over,
});

/** WCAG bağıl parlaklık. */
function luminance(hex: string): number {
  const channel = (i: number) => {
    const value = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

describe('ana sayfa afişi (vitrin 1)', () => {
  it('her markette bütün hazır afişler sırayla açık', () => {
    for (const market of ['TR', 'BG'] as const) {
      const { slides } = marketDefaults(market).homeHero;
      expect(slides.map((s) => s.id)).toEqual([...BUILT_IN_SLIDES]);
      expect(slides.map((s) => s.order)).toEqual([1, 2, 3, 4, 5]);
    }
  });

  it('beyaz yazı her temada okunur (≥ 4.5:1)', () => {
    for (const { from, to } of Object.values(HERO_THEMES)) {
      for (const color of [from, to]) {
        expect(1.05 / (luminance(color) + 0.05)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('kendi adresine giden afiş site içi adres ister', () => {
    const custom = (path: string | null) =>
      heroSlideSchema.safeParse(slide({ target: 'CUSTOM', path })).success;
    expect(custom('/tr/arama?q=bisiklet')).toBe(true);
    expect(custom(null)).toBe(false);
    expect(custom('//baska.site')).toBe(false);
    expect(custom('/\\baska.site')).toBe(false);
    expect(custom('https://baska.site')).toBe(false);
    expect(custom('javascript:alert(1)')).toBe(false);
  });

  it('yeni afiş metinsiz olmaz, hazır afiş olur', () => {
    const none = { tr: null, bg: null, en: null };
    expect(heroSlideSchema.safeParse(slide({ texts: none })).success).toBe(false);
    expect(heroSlideSchema.safeParse(slide({ id: 'deals', texts: none })).success).toBe(true);
  });

  it('aynı kimlik iki kez olmaz', () => {
    const config = { enabled: true, autoplaySeconds: 7, slides: [slide(), slide()] };
    expect(homeHeroSchema.safeParse(config).success).toBe(false);
  });

  it('panel yalnızca değişen afişi yazar, yeni afiş eklenir', () => {
    const defaults = marketDefaults('TR').homeHero;
    const schema = sectionSchema('homeHero');
    const value = {
      ...defaults,
      slides: [
        ...defaults.slides.map((s) => (s.id === 'games' ? { ...s, enabled: false } : s)),
        slide(),
      ],
    };
    const diff = diffValue(schema, defaults, value);
    expect(diff).toEqual({ slides: [{ id: 'games', enabled: false }, slide()] });
    expect(mergeValue(schema, defaults, diff)).toEqual(value);
  });
});
