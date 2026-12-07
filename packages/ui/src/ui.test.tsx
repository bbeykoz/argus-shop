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
    expect(html).toContain('border-input');
    expect(html).toContain('h-12');
    expect(html).toContain('w-full');
  });
});

describe('Card', () => {
  it('sınıfları birleştirir', () => {
    expect(renderToStaticMarkup(<Card className="p-2">x</Card>)).toContain('p-2');
  });
});

describe('form', () => {
  it('Field etiketi, ipucunu ve hatayı bağlar', async () => {
    const { Field, Input, fieldAria } = await import('./index.js');
    const withHint = renderToStaticMarkup(
      <Field id="email" label="E-posta" hint="ipucu">
        <Input {...fieldAria('email', undefined, 'ipucu')} />
      </Field>,
    );
    expect(withHint).toContain('for="email"');
    expect(withHint).toContain('aria-describedby="email-hint"');
    expect(withHint).toContain('id="email-hint"');

    const withError = renderToStaticMarkup(
      <Field id="email" label="E-posta" hint="ipucu" error="Hatalı">
        <Input {...fieldAria('email', 'Hatalı')} />
      </Field>,
    );
    expect(withError).toContain('aria-invalid="true"');
    expect(withError).toContain('aria-describedby="email-error"');
    expect(withError).toContain('role="alert"');
    expect(withError).not.toContain('email-hint"');
  });

  it('Textarea, Select ve Label', async () => {
    const { Label, Select, Textarea } = await import('./index.js');
    const html = renderToStaticMarkup(
      <>
        <Label htmlFor="a">A</Label>
        <Textarea id="a" />
        <Select id="b">
          <option>x</option>
        </Select>
      </>,
    );
    expect(html).toContain('<textarea');
    expect(html).toContain('<select');
  });
});

describe('geri bildirim', () => {
  it('Alert tonuna göre rol alır', async () => {
    const { Alert } = await import('./index.js');
    expect(renderToStaticMarkup(<Alert tone="danger">x</Alert>)).toContain('role="alert"');
    expect(renderToStaticMarkup(<Alert tone="success">x</Alert>)).toContain('role="status"');
    expect(renderToStaticMarkup(<Alert>x</Alert>)).not.toContain('role=');
    expect(renderToStaticMarkup(<Alert role="note">x</Alert>)).toContain('role="note"');
  });

  it('Badge ve LogoMark', async () => {
    const { Badge, LogoMark } = await import('./index.js');
    expect(renderToStaticMarkup(<Badge tone="trust">Onaylı</Badge>)).toContain('bg-trust-muted');
    expect(renderToStaticMarkup(<LogoMark title="Argus" />)).toContain('aria-label="Argus"');
  });

  it('Avatar: fotoğraf veya baş harfler', async () => {
    const { Avatar } = await import('./index.js');
    expect(renderToStaticMarkup(<Avatar name="Ayşe Yılmaz" src="https://x/a.png" />)).toContain(
      '<img',
    );
    expect(renderToStaticMarkup(<Avatar name="ayşe yılmaz" />)).toContain('>AY<');
    expect(renderToStaticMarkup(<Avatar name="Иван" />)).toContain('>И<');
    expect(renderToStaticMarkup(<Avatar name="  " />)).toContain('>?<');
    expect(renderToStaticMarkup(<Avatar name="A" src="https://x/a.png" decorative />)).toContain(
      'alt=""',
    );
    expect(renderToStaticMarkup(<Avatar name="A" decorative />)).toContain('aria-hidden="true"');
  });
});
