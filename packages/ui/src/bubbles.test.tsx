import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { bubbleSpecs, Bubbles } from './bubbles.js';

describe('bubbleSpecs', () => {
  it('istenen sayıda ve deterministik (sunucu ile istemci aynı)', () => {
    const specs = bubbleSpecs(12);
    expect(specs).toHaveLength(12);
    expect(bubbleSpecs(12)).toEqual(specs);
  });

  it('değerler tasarım aralıklarında', () => {
    for (const b of bubbleSpecs(40)) {
      expect(b.size).toBeGreaterThanOrEqual(120);
      expect(b.size).toBeLessThanOrEqual(420);
      expect(b.duration).toBeGreaterThanOrEqual(20);
      expect(b.duration).toBeLessThanOrEqual(45);
      expect(b.delay).toBeGreaterThanOrEqual(-45);
      expect(b.delay).toBeLessThanOrEqual(0);
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.left).toBeLessThanOrEqual(100);
    }
  });
});

describe('Bubbles', () => {
  it('ekran okuyucudan gizli, varsayılan 12 baloncuk', () => {
    const html = renderToStaticMarkup(<Bubbles />);
    expect(html).toMatch(/^<div aria-hidden="true" class="argus-bubbles"/);
    expect(html.match(/<span /g)).toHaveLength(12);
    expect(html).toContain('--b-size:');
  });

  it('hareket azaltma tercihinde animasyon durur', () => {
    const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{\s*\.argus-bubbles span \{\s*animation: none;/,
    );
  });
});
