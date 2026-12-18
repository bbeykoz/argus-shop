import { describe, expect, it } from 'vitest';
import { legalDescription, versionParam } from './legal';

describe('versionParam', () => {
  it('yalnızca sürüm adı', () => {
    expect(versionParam('2026-12-18')).toBe('2026-12-18');
    expect(versionParam(['2026-12-18-2'])).toBe('2026-12-18-2');
    expect(versionParam('latest')).toBeUndefined();
    expect(versionParam(undefined)).toBeUndefined();
  });
});

describe('legalDescription', () => {
  it('başlık, alıntı ve listeyi atlayıp ilk paragrafı düz metin verir', () => {
    const body =
      '> Şablon\n\n## 1. Taraflar\n\n- madde\n\nBu **sözleşme** [Argus](/tr) ile\nkullanıcı arasındadır.';
    expect(legalDescription(body)).toBe('Bu sözleşme Argus ile kullanıcı arasındadır.');
    expect(legalDescription(`Uzun ${'metin '.repeat(50)}`, 20)).toHaveLength(20);
    expect(legalDescription('## yalnız başlık')).toBe('');
  });
});
