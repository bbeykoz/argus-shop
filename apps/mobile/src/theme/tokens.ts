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
    background: '#e4e6ea',
    foreground: '#1f2329',
    card: '#ffffff',
    muted: '#f1f2f4',
    mutedForeground: '#575d66',
    border: '#d5d8dd',
    input: '#bfc4cb',
    primary: '#c2410c',
    primaryForeground: '#ffffff',
    trust: '#0f766e',
    trustForeground: '#ffffff',
    trustMuted: '#d5f5ef',
    accent: '#c2410c',
    accentForeground: '#ffffff',
    accentMuted: '#ffedd5',
    danger: '#b91c1c',
    dangerMuted: '#fee2e2',
    warning: '#fef3c7',
    warningForeground: '#92400e',
    ring: '#ea580c',
  },
  dark: {
    background: '#1e2126',
    foreground: '#eceef1',
    card: '#2a2e35',
    muted: '#33373f',
    mutedForeground: '#a9afb8',
    border: '#3a3f47',
    input: '#4a5059',
    primary: '#fb923c',
    primaryForeground: '#1f2329',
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
