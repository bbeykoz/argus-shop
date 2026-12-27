/**
 * WCAG 2 kontrast oranı ve `styles.css` belirteç okuyucu. Palet değişikliklerini testte
 * eşiklere karşı doğrulamak için (normal metin 4.5:1, büyük metin ve arayüz öğesi 3:1).
 */

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

function channels(hex: string): [number, number, number] {
  if (!HEX.test(hex)) throw new Error(`Geçersiz renk: ${hex}`);
  const raw = hex.slice(1);
  const full = raw.length === 3 ? [...raw].map((c) => c + c).join('') : raw;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255) as [number, number, number];
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) =>
    c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4,
  ) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/** Saydam rengin altındakiyle karışımı; `share` üstteki rengin payıdır (0–1). */
export function mixColors(top: string, bottom: string, share: number): string {
  const under = channels(bottom);
  const mixed = channels(top).map((c, i) =>
    Math.round((c * share + under[i]! * (1 - share)) * 255),
  );
  return `#${mixed.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

const BLOCK_START = {
  space: "[data-theme='space'] {",
  light: "\n[data-theme='light'] {",
  'system-light': "  [data-theme='system'] {",
  dark: "\n[data-theme='dark'],",
  'system-dark': "(prefers-color-scheme: dark) {\n  [data-theme='system'] {",
} as const;

/** Temanın `--argus-*` değerleri, önek olmadan (ör. `primary`). */
export function readThemeTokens(
  css: string,
  theme: keyof typeof BLOCK_START,
): Record<string, string> {
  const start = css.indexOf(BLOCK_START[theme]);
  if (start < 0) throw new Error(`Tema bloğu yok: ${theme}`);
  const body = css.slice(start, css.indexOf('}', start));
  const tokens: Record<string, string> = {};
  for (const [, name, value] of body.matchAll(/--argus-([a-z-]+):\s*([^;]+);/g)) {
    tokens[name!] = value!.trim();
  }
  return tokens;
}
