import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LOCALES } from '@argus/types';
import { NAMESPACES } from '../messages.js';
import { checkTranslations, formatIssues } from './check.js';

const realDir = join(import.meta.dirname, '..', '..', 'locales');

let tmp: string | undefined;
function fixture(files: Record<string, Record<string, unknown> | string>): string {
  tmp = mkdtempSync(join(tmpdir(), 'argus-i18n-'));
  for (const [path, content] of Object.entries(files)) {
    const full = join(tmp, path);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, typeof content === 'string' ? content : JSON.stringify(content));
  }
  return tmp;
}
afterEach(() => {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
  tmp = undefined;
});

const run = (dir: string) =>
  checkTranslations({ dir, locales: ['tr', 'bg'], namespaces: ['common'] });

describe('checkTranslations', () => {
  it('repodaki gerçek çeviri dosyaları geçer', () => {
    const issues = checkTranslations({ dir: realDir, locales: LOCALES, namespaces: NAMESPACES });
    expect(formatIssues(issues)).toBe('');
  });

  it('eksik anahtarı yakalar', () => {
    const dir = fixture({ 'tr/common.json': { a: 'A', b: 'B' }, 'bg/common.json': { a: 'А' } });
    expect(run(dir)).toEqual([
      expect.objectContaining({ locale: 'bg', key: 'b', message: 'Eksik çeviri' }),
    ]);
  });

  it('fazla anahtarı yakalar', () => {
    const dir = fixture({ 'tr/common.json': { a: 'A' }, 'bg/common.json': { a: 'А', z: 'Я' } });
    expect(run(dir)[0]?.message).toMatch(/Fazla anahtar/);
  });

  it('iç içe anahtarları karşılaştırır', () => {
    const dir = fixture({
      'tr/common.json': { market: { TR: 'Türkiye', BG: 'Bulgaristan' } },
      'bg/common.json': { market: { TR: 'Турция' } },
    });
    expect(run(dir)).toEqual([expect.objectContaining({ key: 'market.BG' })]);
  });

  it('boş çeviriyi yakalar', () => {
    const dir = fixture({ 'tr/common.json': { a: 'A' }, 'bg/common.json': { a: '  ' } });
    expect(run(dir)[0]?.message).toBe('Boş çeviri');
  });

  it('ICU sözdizimi hatasını yakalar', () => {
    const dir = fixture({
      'tr/common.json': { n: '{count, plural, one {# ilan} other {# ilan}}' },
      'bg/common.json': { n: '{count, plural, one {# обява}' },
    });
    expect(run(dir)[0]?.message).toMatch(/ICU/);
  });

  it('plural içinde other zorunlu', () => {
    const dir = fixture({
      'tr/common.json': { n: '{count, plural, one {# ilan}}' },
      'bg/common.json': { n: '{count, plural, one {# обява} other {# обяви}}' },
    });
    expect(run(dir)[0]).toEqual(
      expect.objectContaining({ locale: 'tr', message: expect.stringMatching(/ICU/) }),
    );
  });

  it('farklı argüman adlarını yakalar', () => {
    const dir = fixture({
      'tr/common.json': { h: 'Merhaba {name}, {count, plural, other {# {item}}}' },
      'bg/common.json': { h: 'Здравей {nam}, {count, plural, other {# {item}}}' },
    });
    expect(run(dir)[0]?.message).toMatch(/Argümanlar farklı/);
  });

  it('eksik dosya, eksik klasör, geçersiz JSON ve tanımsız dosyayı yakalar', () => {
    const dir = fixture({ 'tr/common.json': '{ bozuk', 'tr/extra.json': {} });
    const messages = run(dir).map((i) => i.message);
    expect(messages).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/Geçersiz JSON/),
        'Tanımsız ad alanı dosyası',
        'Dil klasörü yok',
      ]),
    );
    const missingFile = fixture({ 'tr/common.json': { a: 'A' }, 'bg/other.json': {} });
    expect(run(missingFile).map((i) => i.message)).toContain('Dosya eksik');
  });

  it('metin olmayan değeri reddeder', () => {
    const dir = fixture({
      'tr/common.json': { a: 1, b: ['x'] },
      'bg/common.json': { a: 1, b: ['x'] },
    });
    expect(run(dir).filter((i) => i.message.includes('metin veya nesne'))).toHaveLength(4);
  });

  it('boş dil listesini reddeder', () => {
    expect(checkTranslations({ dir: realDir, locales: [], namespaces: [] })).toHaveLength(1);
  });
});
