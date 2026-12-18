import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Markdown, parseMarkdown, safeHref } from './markdown.js';

describe('parseMarkdown', () => {
  it('başlık, paragraf, liste, numaralı liste ve alıntıyı ayırır', () => {
    const blocks = parseMarkdown(
      '> Not\n\n## 1. Taraflar\n\nBirinci satır\nikinci satır\n\n- a\n- b\n  devam\n\n1. bir\n2. iki\n\n#### Alt',
    );
    expect(blocks).toEqual([
      { kind: 'quote', text: 'Not' },
      { kind: 'heading', level: 2, text: '1. Taraflar' },
      { kind: 'paragraph', text: 'Birinci satır ikinci satır' },
      { kind: 'list', ordered: false, items: ['a', 'b devam'] },
      { kind: 'list', ordered: true, items: ['bir', 'iki'] },
      { kind: 'heading', level: 3, text: 'Alt' },
    ]);
  });
});

describe('safeHref', () => {
  it('yalnızca site içi yol ve https', () => {
    expect(safeHref('/tr/legal/terms')).toBe('/tr/legal/terms');
    expect(safeHref('https://example.com/a')).toBe('https://example.com/a');
    expect(safeHref('//evil.example')).toBeNull();
    expect(safeHref('javascript:alert(1)')).toBeNull();
    expect(safeHref('http://example.com')).toBeNull();
  });
});

describe('Markdown', () => {
  it('ham HTML kaçırılır; kalın ve güvenli bağlantı işlenir', () => {
    const html = renderToStaticMarkup(
      <Markdown
        source={
          '<script>alert(1)</script> **önemli** [metin](/tr/legal) [kötü](javascript:x) [dış](https://a.example)'
        }
      />,
    );
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('<strong>önemli</strong>');
    expect(html).toContain('href="/tr/legal"');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('kötü');
    expect(html).toContain('rel="noopener noreferrer nofollow"');
  });

  it('başlık ve listeleri öğe olarak çizer', () => {
    const html = renderToStaticMarkup(<Markdown source={'### Başlık\n\n1. a\n\n- b'} />);
    expect(html).toContain('<h3');
    expect(html).toContain('<ol');
    expect(html).toContain('<ul');
  });
});
