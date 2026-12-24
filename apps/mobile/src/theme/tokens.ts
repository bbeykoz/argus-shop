/**
 * Argus tasarım belirteçleri, mobil karşılığı. Renkler `@argus/ui/src/styles.css` ile birebir
 * aynıdır; `tokens.test.ts` iki dosyanın ayrışmasını engeller. Renk değişikliği önce CSS'te
 * yapılır, sonra buraya taşınır.
 *
 * Yazı tipi: sistem fontu (iOS San Francisco, Android Roboto); ikisi de Kiril alfabesini
 * destekler (CLAUDE.md 6.2).
 */
export interface Palette {
  readonly background: string;
  readonly foreground: string;
  readonly card: string;
  readonly muted: string;
  readonly mutedForeground: string;
  readonly border: string;
  readonly input: string;
  readonly primary: string;
  readonly primaryForeground: string;
  readonly trust: string;
  readonly trustForeground: string;
  readonly trustMuted: string;
  readonly accent: string;
  readonly accentForeground: string;
  readonly accentMuted: string;
  readonly danger: string;
  readonly dangerMuted: string;
  readonly warning: string;
  readonly warningForeground: string;
  readonly ring: string;
}

export const PALETTES: Readonly<Record<'light' | 'dark', Palette>> = {
  light: {
    background: '#1f2127',
    foreground: '#eef0f3',
    card: '#2a2c33',
    muted: '#33353d',
    mutedForeground: '#a3a8b2',
    border: '#3a3d46',
    input: '#4a4d57',
    primary: '#f97316',
    primaryForeground: '#111318',
    trust: '#34d399',
    trustForeground: '#052e22',
    trustMuted: '#123a2e',
    accent: '#fb923c',
    accentForeground: '#1f1305',
    accentMuted: '#3a2716',
    danger: '#f87171',
    dangerMuted: '#3f1d20',
    warning: '#3a2f12',
    warningForeground: '#fcd34d',
    ring: '#fb923c',
  },
  dark: {
    background: '#121317',
    foreground: '#eceef1',
    card: '#1b1c21',
    muted: '#24262c',
    mutedForeground: '#a3a8b2',
    border: '#2c2e35',
    input: '#3d4048',
    primary: '#fb923c',
    primaryForeground: '#111318',
    trust: '#2dd4bf',
    trustForeground: '#042f2b',
    trustMuted: '#0d3b37',
    accent: '#fb923c',
    accentForeground: '#2a1203',
    accentMuted: '#3d2210',
    danger: '#f87171',
    dangerMuted: '#3f1518',
    warning: '#3a2c0b',
    warningForeground: '#fcd34d',
    ring: '#fb923c',
  },
};

/** 4 pt tabanlı boşluk ölçeği. */
export const SPACE = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

export const RADIUS = { sm: 6, md: 10, lg: 16, full: 999 } as const;

export const TYPE = {
  title: { fontSize: 26, lineHeight: 32, fontWeight: '700' },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' },
  small: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
} as const;

/** Dokunma hedefi en az 44 pt (Apple HIG / WCAG 2.5.5). */
export const MIN_TOUCH = 44;
