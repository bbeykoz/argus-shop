import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FileInput } from './file-input.js';

describe('FileInput', () => {
  it('gerçek dosya alanı kalır; görünen kutu ekran okuyucuya kapalıdır', () => {
    const html = renderToStaticMarkup(
      <FileInput
        id="belge"
        name="document"
        accept="image/png"
        required
        chooseLabel="Dosya seç"
        emptyLabel="Dosya seçilmedi"
        data-testid="belge-alani"
      />,
    );
    expect(html).toContain('type="file"');
    expect(html).toContain('id="belge"');
    expect(html).toContain('name="document"');
    expect(html).toContain('required=""');
    expect(html).toContain('data-testid="belge-alani"');
    expect(html).toMatch(/<div aria-hidden="true"[^>]*>.*Dosya seç.*Dosya seçilmedi/);
  });
});
