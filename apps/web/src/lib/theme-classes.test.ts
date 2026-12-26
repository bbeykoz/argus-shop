import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const SOURCES = new URL('../', import.meta.url);

/**
 * `warning`, `info` ve `*-muted` zemin renkleridir: yazı olunca koyu kartta görünmezler (dolu
 * yıldızlar böyleydi). `success` diye bir belirteç yoktur; sınıf sessizce boşa düşer.
 */
const BACKGROUND_AS_TEXT =
  /\btext-(?:warning|info|trust-muted|accent-muted|danger-muted|success)(?![\w-])/;

it('uses no background token as a text colour', () => {
  const wrong = readdirSync(SOURCES, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.tsx'))
    .filter((file) => BACKGROUND_AS_TEXT.test(readFileSync(new URL(file, SOURCES), 'utf8')));
  expect(wrong).toEqual([]);
});
