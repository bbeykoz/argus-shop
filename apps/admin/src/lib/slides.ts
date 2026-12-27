import type { HeroSlide, HeroText } from '@argus/config';
import type { Locale } from '@argus/types';

const EMPTY: HeroText = { title: '', body: '', cta: '' };

/** Ayar değeri afiş listesiyse afişler; değilse `null` (ham JSON düzenlenir). */
export function asSlides(value: unknown): readonly HeroSlide[] | null {
  return Array.isArray(value) &&
    value.every(
      (item) => typeof item === 'object' && item !== null && 'id' in item && 'texts' in item,
    )
    ? (value as readonly HeroSlide[])
    : null;
}

export const withSlide = (
  slides: readonly HeroSlide[],
  id: string,
  change: Partial<HeroSlide>,
): HeroSlide[] => slides.map((slide) => (slide.id === id ? { ...slide, ...change } : slide));

/** Bir dilin metni; bütün alanları boşalınca dil yeniden hazır metne döner (`null`). */
export function withText(
  slide: HeroSlide,
  locale: Locale,
  field: keyof HeroText,
  value: string,
): HeroSlide {
  const text = { ...(slide.texts[locale] ?? EMPTY), [field]: value };
  const empty = Object.values(text).every((part) => part.trim() === '');
  return { ...slide, texts: { ...slide.texts, [locale]: empty ? null : text } };
}

/** Yeni afiş: sıranın sonunda, boştaki ilk `ozel-N` kimliğiyle ve yayında değil. */
export function newSlide(slides: readonly HeroSlide[]): HeroSlide {
  const ids = new Set(slides.map((slide) => slide.id));
  let n = 1;
  while (ids.has(`ozel-${n}`)) n += 1;
  return {
    id: `ozel-${n}`,
    enabled: false,
    order: Math.min(99, Math.max(0, ...slides.map((slide) => slide.order)) + 1),
    theme: 'ember',
    target: 'STORES',
    path: null,
    texts: { tr: null, bg: null, en: null },
  };
}
