/** Tema tercihi çerezi: httpOnly değil, istemci de yazar (gizli bilgi değildir). */
export const THEME_COOKIE = 'argus_theme';
export const THEMES = ['space', 'light', 'dark', 'system'] as const;
export type Theme = (typeof THEMES)[number];

/** Site uzay grisiyle açılır (ADR-0094); açık, gece ve sistem teması seçilir (ADR-0116). */
export function parseTheme(value: string | undefined, fallback: Theme = 'space'): Theme {
  return (THEMES as readonly string[]).includes(value ?? '') ? (value as Theme) : fallback;
}

export function themeCookie(theme: Theme): string {
  return `${THEME_COOKIE}=${theme}; Path=/; Max-Age=31536000; SameSite=Lax`;
}
