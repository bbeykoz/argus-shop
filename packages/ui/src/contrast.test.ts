import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, mixColors, readThemeTokens } from './contrast.js';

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

describe('mixColors', () => {
  it('payı kadar karıştırır', () => {
    expect(mixColors('#ffffff', '#000000', 1)).toBe('#ffffff');
    expect(mixColors('#ffffff', '#000000', 0)).toBe('#000000');
    expect(mixColors('#ff0000', '#0000ff', 0.5)).toBe('#800080');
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
  ['primary', 'background'],
  ['primary', 'muted'],
  ['price', 'background'],
  ['foreground', 'muted'],
  ['muted-foreground', 'muted'],
  ['muted-foreground', 'band'],
  ['danger', 'muted'],
  ['danger', 'danger-muted'],
  ['trust', 'card'],
  ['trust', 'trust-muted'],
  ['accent', 'card'],
  ['accent', 'accent-muted'],
  ['accent-foreground', 'accent'],
  // Yıldızlar ve uyarı simgeleri kartta bu renkle durur.
  ['warning-foreground', 'card'],
  ['warning-foreground', 'warning'],
] as const;
const UI_PAIRS = [
  ['chart', 'card'],
  ['ring', 'background'],
  ['ring', 'card'],
  ['ring', 'muted'],
] as const;
/** Saydam kartın üstündeki yazılar. */
const CARD_TEXTS = ['foreground', 'muted-foreground', 'primary', 'trust', 'price', 'danger'];
/** Kartın altından görünebilen zeminler: sayfa, üstteki parlama ve baloncuk. */
const BEHIND_CARD = ['background', 'background-glow', 'bubble'];
/** Rengin kendi soluk zeminindeki simge ya da çip: simge 3:1, çip yazısı 4.5:1. */
const TINTS = [
  ['primary', 0.15, 3],
  ['trust', 0.15, 4.5],
] as const;

describe.each(['space', 'light', 'dark'] as const)('%s tema belirteçleri', (theme) => {
  const tokens = readThemeTokens(css, theme);

  it.each(TEXT_PAIRS)('%s / %s ≥ 4.5', (fg, bg) => {
    expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(UI_PAIRS)('%s / %s ≥ 3', (fg, bg) => {
    expect(contrastRatio(tokens[fg]!, tokens[bg]!)).toBeGreaterThanOrEqual(3);
  });

  it('saydam kart, arkasındaki her zeminde yazıyı okutur', () => {
    const opacity = Number.parseFloat(tokens['card-opacity']!) / 100;
    for (const behind of BEHIND_CARD) {
      const card = mixColors(tokens.card!, tokens[behind]!, opacity);
      for (const text of CARD_TEXTS) {
        expect(contrastRatio(tokens[text]!, card), `${text} / ${behind}`).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
  });

  it.each(TINTS)('%s kendi soluk zemininde (%s) ≥ %s', (name, share, least) => {
    const tint = mixColors(tokens[name]!, tokens.card!, share);
    expect(contrastRatio(tokens[name]!, tint)).toBeGreaterThanOrEqual(least);
  });
});

describe('readThemeTokens', () => {
  it('sistem koyu bloğu koyu temayla aynı', () => {
    expect(readThemeTokens(css, 'system-dark')).toEqual(readThemeTokens(css, 'dark'));
  });

  it('sistem açık bloğu açık temayla aynı', () => {
    expect(readThemeTokens(css, 'system-light')).toEqual(readThemeTokens(css, 'light'));
  });

  it('uzay grisi: şerit zeminden açık, baloncuk ve fiyat belirteçleri var', () => {
    const space = readThemeTokens(css, 'space');
    expect(space).toMatchObject({ band: '#2e3038', background: '#1f2127', primary: '#fa7a1f' });
    expect(space.bubble).toBeDefined();
    expect(space.price).toBeDefined();
  });

  it('açık tema gerçekten açıktır: beyaz kart, açık zemin, koyu yazı', () => {
    const light = readThemeTokens(css, 'light');
    expect(light.card).toBe('#ffffff');
    expect(contrastRatio(light.background!, '#000000')).toBeGreaterThan(17);
    expect(contrastRatio(light.foreground!, '#ffffff')).toBeGreaterThan(15);
  });

  it('her tema aynı belirteçleri tanımlar', () => {
    const names = (theme: 'space' | 'light' | 'dark') =>
      Object.keys(readThemeTokens(css, theme)).toSorted();
    expect(names('light')).toEqual(names('space'));
    expect(names('dark')).toEqual(names('space'));
  });

  it('renkli panonun beyaz yazısı her temada koyu zemindedir', () => {
    for (const theme of ['space', 'light', 'dark'] as const) {
      const tokens = readThemeTokens(css, theme);
      expect(contrastRatio('#ffffff', tokens.deep!)).toBeGreaterThanOrEqual(12);
    }
  });
});
