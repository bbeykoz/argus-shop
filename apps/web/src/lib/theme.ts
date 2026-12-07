/** Tema tercihi çerezi: httpOnly değil, istemci de yazar (gizli bilgi değildir). */
export const THEME_COOKIE = 'argus_theme';
export const THEMES = ['light', 'dark', 'system'] as const;
export type Theme = (typeof THEMES)[number];

/** Genel pazar açık temayla açılır (tasarım kararı, 1e). Dijital bölüm kendi varsayılanını verir. */
export function parseTheme(value: string | undefined, fallback: Theme = 'light'): Theme {
  return (THEMES as readonly string[]).includes(value ?? '') ? (value as Theme) : fallback;
}

export function themeCookie(theme: Theme): string {
  return `${THEME_COOKIE}=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
