import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button, Card, cn } from './index.js';

describe('cn', () => {
  it('çakışan Tailwind sınıflarında sonuncusunu bırakır', () => {
    expect(cn('px-2 py-1', 'px-4', { hidden: false }, undefined)).toBe('py-1 px-4');
  });
});

describe('Button', () => {
  it('varsayılan olarak type="button" ve varsayılan varyant', () => {
    const html = renderToStaticMarkup(<Button>Kaydet</Button>);
    expect(html).toContain('type="button"');
    expect(html).toContain('bg-primary');
    expect(html).toContain('h-10');
  });

  it('varyant ve ek sınıfları uygular', () => {
    const html = renderToStaticMarkup(
      <Button variant="outline" size="lg" type="submit" className="w-full">
        Gönder
      </Button>,
    );
    expect(html).toContain('type="submit"');
    expect(html).toContain('border-border');
    expect(html).toContain('h-12');
    expect(html).toContain('w-full');
  });
});

describe('Card', () => {
  it('sınıfları birleştirir', () => {
    expect(renderToStaticMarkup(<Card className="p-2">x</Card>)).toContain('p-2');
  });
});
