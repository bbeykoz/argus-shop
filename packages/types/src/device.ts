/**
 * Tarayıcı kimliğinden okunur cihaz adı ("Chrome · Windows"): açık oturumlar ve yeni giriş
 * bildirimi. Marka adları çevrilmez. Hiçbiri tanınmazsa `null`.
 *
 * Sıra önemlidir: Edge, Opera ve Samsung Internet kendini Chrome, Chrome da Safari diye tanıtır;
 * iPhone "like Mac OS X", Android "Linux" yazar.
 */
const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/\b(?:Edg|EdgA|EdgiOS)\//, 'Edge'],
  [/\b(?:OPR|OPT|OPX)\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\bYaBrowser\//, 'Yandex'],
  [/\b(?:Firefox|FxiOS)\//, 'Firefox'],
  [/\b(?:Chrome|CriOS)\//, 'Chrome'],
  [/\bSafari\//, 'Safari'],
];
const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/\biPhone\b/, 'iPhone'],
  [/\biPad\b/, 'iPad'],
  [/\bAndroid\b/, 'Android'],
  [/\bWindows\b/, 'Windows'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bMac(?:intosh| OS X)\b/, 'Mac'],
  [/\bLinux\b/, 'Linux'],
];

const match = (table: readonly (readonly [RegExp, string])[], text: string) =>
  table.find(([pattern]) => pattern.test(text))?.[1];

export function deviceLabel(userAgent: string | null | undefined): string | null {
  if (!userAgent) return null;
  const names = [match(BROWSERS, userAgent), match(SYSTEMS, userAgent)].filter(Boolean);
  return names.length > 0 ? names.join(' · ') : null;
}
