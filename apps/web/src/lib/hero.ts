import {
  isBuiltInSlide,
  type BuiltInSlide,
  type HeroSlide,
  type HeroTarget,
  type HeroText,
  type HomeHeroConfig,
  type WorldId,
} from '@argus/config';
import type { Locale } from '@argus/types';

export interface ShownSlide {
  readonly slide: HeroSlide;
  readonly text: HeroText;
}

/**
 * Gösterilecek afişler, sırasıyla (vitrin 1, ADR-0115). Metin sırası: panelde bu dile yazılan,
 * hazır afişin çevirisi, panelde marketin varsayılan diline yazılan, yazılmış herhangi biri.
 */
export function shownSlides(
  config: HomeHeroConfig,
  locale: Locale,
  defaultLocale: Locale,
  builtIn: (id: BuiltInSlide) => HeroText,
): ShownSlide[] {
  if (!config.enabled) return [];
  return config.slides
    .filter((slide) => slide.enabled)
    .toSorted((a, b) => a.order - b.order)
    .flatMap((slide) => {
      const { texts, id } = slide;
      const text =
        texts[locale] ??
        (isBuiltInSlide(id) ? builtIn(id) : null) ??
        texts[defaultLocale] ??
        Object.values(texts).find((item) => item !== null);
      return text ? [{ slide, text }] : [];
    });
}

/** Afişin yanındaki ürünlerin kaynağı: bir dünyanın son ilanları ya da fiyatı düşenler. */
export type HeroProducts = WorldId | 'drops';
export const HERO_PRODUCTS: Record<HeroTarget, HeroProducts | null> = {
  STORES: 'stores',
  PRICE_DROPS: 'drops',
  BEST_SELLERS: 'stores',
  CLASSIFIEDS: 'classifieds',
  SECONDHAND: 'secondhand',
  GAMES: 'games',
  SELL: 'secondhand',
  SAFETY: null,
  CUSTOM: null,
};
