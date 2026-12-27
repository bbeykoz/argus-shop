import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PALETTES, type Palette } from './tokens';

/** `--argus-muted-foreground` → `mutedForeground` */
function camel(name: string): string {
  return name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

function cssBlock(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  return Object.fromEntries(
    [...body.matchAll(/--argus-([a-z-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [
      camel(m[1] ?? ''),
      (m[2] ?? '').toLowerCase(),
    ]),
  );
}

describe('tasarım belirteçleri', () => {
  const css = readFileSync(join(__dirname, '../../../../packages/ui/src/styles.css'), 'utf8');

  it.each([
    // Uygulamanın gündüz görünümü sitenin varsayılan temasıdır (uzay grisi, ADR-0116).
    ['light', ":root,\n[data-theme='space']"],
    ['dark', "[data-theme='dark']"],
  ] as const)('%s palet web ile aynı', (name, selector) => {
    const web = cssBlock(css, selector);
    const mobile: Palette = PALETTES[name];
    for (const [key, value] of Object.entries(mobile)) {
      expect([key, value]).toEqual([key, web[key]]);
    }
  });
});
