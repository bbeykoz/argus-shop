import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, readThemeTokens } from './contrast.js';

const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');

describe('contrastRatio', () => {
  it('beyaz ile siyah 21:1', () => {
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 1);
  });

  it('kısa hex ve büyük harf aynı sonucu verir', () => {
    expect(contrastRatio('#FFF', '#000000')).toBeCloseTo(21, 1);
  });

  it('ana turuncu düğme beyaz yazıyla AA', () => {
    expect(contrastRatio('#C2410C', '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });

  it('geçersiz rengi reddeder', () => {
    expect(() => contrastRatio('orange', '#fff')).toThrow();
  });
});

/** Metin çiftleri 4.5:1, arayüz öğeleri 3:1 (WCAG AA). */
const TEXT_PAIRS = [
  ['primary-foreground', 'primary'],
  ['foreground', 'background'],
  ['foreground', 'card'],
  ['band-foreground', 'band'],
  ['price', 'card'],
  ['muted-foreground', 'card'],
  ['muted-foreground', 'background'],
  ['trust-foreground', 'trust'],
  ['info-foreground', 'info'],
  ['danger-foreground', 'danger'],
  ['danger', 'card'],
  ['primary', 'card'],
] as const;
const UI_PAIRS = [['trust', 'card']] as const;

describe.each(['light', 'dark'] as const)('%s tema belirteçleri', (theme) => {
  const tokens = readThemeTokens(css, theme);

  it.each(TEXT_PAIRS)('%s / %s ≥ 4.5', (fg, bg) => {
    expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(UI_PAIRS)('%s / %s ≥ 3', (fg, bg) => {
    expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(3);
  });
});

describe('readThemeTokens', () => {
  it('sistem koyu bloğu koyu temayla aynı', () => {
    expect(readThemeTokens(css, 'system-dark')).toEqual(readThemeTokens(css, 'dark'));
  });

  it('uzay grisi: şerit zeminden açık, baloncuk ve fiyat belirteçleri var', () => {
    const light = readThemeTokens(css, 'light');
    expect(light).toMatchObject({ band: '#2e3038', background: '#1f2127', primary: '#f97316' });
    expect(light.bubble).toBeDefined();
    expect(light.price).toBeDefined();
  });
});
