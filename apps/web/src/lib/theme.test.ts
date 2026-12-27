import { describe, expect, it } from 'vitest';
import { parseTheme, themeCookie } from './theme';

describe('tema', () => {
  it('geçersiz değerde varsayılana düşer', () => {
    expect(parseTheme('dark')).toBe('dark');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('system')).toBe('system');
    expect(parseTheme('neon')).toBe('space');
    expect(parseTheme(undefined)).toBe('space');
    expect(parseTheme(undefined, 'dark')).toBe('dark');
  });

  it('çerez bir yıl, tüm sitede', () => {
    expect(themeCookie('dark')).toBe('argus_theme=dark; Path=/; Max-Age=31536000; SameSite=Lax');
  });
});
