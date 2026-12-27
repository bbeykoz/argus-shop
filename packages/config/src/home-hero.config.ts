/**
 * Ana sayfanın kayan afişi (vitrin 1, ADR-0115). Afişlerin sırası, hedefi ve metni market
 * ayarındadır (`homeHero`); renk temaları ve hazır afişlerin kimlikleri burada durur. Hazır afişin
 * metni çeviri dosyasındadır (`web.hero.slides.<kimlik>`), panelde yazılan metin onun yerine geçer.
 */
export const HERO_THEME_IDS = ['ember', 'ocean', 'forest', 'violet', 'rose', 'gold'] as const;
export type HeroThemeId = (typeof HERO_THEME_IDS)[number];

export interface HeroTheme {
  /** Zeminin koyu başlangıcı ve bitişi: üstünde beyaz metin okunur (≥ 4.5:1). */
  readonly from: string;
  readonly to: string;
  /** Parlama ve vurgu rengi (süs). */
  readonly glow: string;
}

export const HERO_THEMES: Readonly<Record<HeroThemeId, HeroTheme>> = {
  ember: { from: '#7c2d12', to: '#1c1917', glow: '#fb923c' },
  ocean: { from: '#1e3a8a', to: '#0f172a', glow: '#38bdf8' },
  forest: { from: '#065f46', to: '#0c1f1a', glow: '#34d399' },
  violet: { from: '#5b21b6', to: '#1a1033', glow: '#c084fc' },
  rose: { from: '#9f1239', to: '#240b16', glow: '#fb7185' },
  gold: { from: '#713f12', to: '#1c1710', glow: '#facc15' },
};

/** Afişin götürdüğü yer. `CUSTOM`: panelde yazılan site içi adres (`path`). */
export const HERO_TARGETS = [
  'STORES',
  'PRICE_DROPS',
  'BEST_SELLERS',
  'CLASSIFIEDS',
  'SECONDHAND',
  'GAMES',
  'SELL',
  'SAFETY',
  'CUSTOM',
] as const;
export type HeroTarget = (typeof HERO_TARGETS)[number];

/** Metni çeviri dosyasında hazır duran afişler. */
export const BUILT_IN_SLIDES = ['deals', 'classifieds', 'games', 'sell', 'safety'] as const;
export type BuiltInSlide = (typeof BUILT_IN_SLIDES)[number];

export const isBuiltInSlide = (id: string): id is BuiltInSlide =>
  (BUILT_IN_SLIDES as readonly string[]).includes(id);
