import { useColorScheme } from 'react-native';
import { PALETTES, type Palette } from './tokens';

export * from './tokens';

/** Cihazın açık/koyu tercihine göre palet. */
export function usePalette(): Palette {
  return PALETTES[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
