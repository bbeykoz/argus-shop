import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLIENT_NAMESPACES } from './client-namespaces';

const SRC = join(import.meta.dirname, '..');

/** Kaynakta `useTranslations('ad.alani')` ile istenen ad alanlarının kökleri ve ilk dosyaları. */
function usedNamespaces(): Map<string, string> {
  const used = new Map<string, string>();
  for (const file of readdirSync(SRC, { recursive: true, encoding: 'utf8' })) {
    if (!/\.tsx?$/.test(file) || file.includes('.test.')) continue;
    const source = readFileSync(join(SRC, file), 'utf8');
    for (const [, root] of source.matchAll(/useTranslations\(\s*['"`]([A-Za-z]+)/g)) {
      if (root && !used.has(root)) used.set(root, file);
    }
  }
  return used;
}

describe('CLIENT_NAMESPACES', () => {
  it('istemci bileşenlerinin istediği her ad alanını gönderir', () => {
    const used = usedNamespaces();
    expect(used.size).toBeGreaterThan(5);
    const sent = new Set<string>(CLIENT_NAMESPACES);
    expect([...used].filter(([root]) => !sent.has(root))).toEqual([]);
  });
});
