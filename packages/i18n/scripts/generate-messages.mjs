// locales/{locale}/{namespace}.json dosyalarını tek bir TypeScript modülüne çevirir.
// JSON'u doğrudan import etmek Node ESM'de import attribute, Metro'da ise ayrı destek
// gerektirdiği için tüm ortamlarda aynı çalışan düz bir TS modülü üretiyoruz.
//
// Anahtar türleri yalnızca kaynak dilden (tr) ve ad alanı başına ayrı sabitlerden çıkar: bütün
// diller tek sabitte olunca tür, derleyicinin yazabileceği uzunluğu aşar (TS7056).
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SOURCE = 'tr';
const root = join(import.meta.dirname, '..');
const localesDir = join(root, 'locales');
const outFile = join(root, 'src', 'generated', 'messages.ts');

const read = (locale) =>
  Object.fromEntries(
    readdirSync(join(localesDir, locale))
      .filter((file) => file.endsWith('.json'))
      .sort()
      .map((file) => [
        file.slice(0, -'.json'.length),
        JSON.parse(readFileSync(join(localesDir, locale, file), 'utf8')),
      ]),
  );
const json = (value) => JSON.stringify(value, null, 2);

const locales = readdirSync(localesDir).sort();
const source = read(SOURCE);
const namespaces = Object.keys(source);

mkdirSync(join(root, 'src', 'generated'), { recursive: true });
writeFileSync(
  outFile,
  [
    '// Bu dosya scripts/generate-messages.mjs tarafından üretilir. Elle düzenlemeyin.',
    ...namespaces.map((name) => `const ${name} = ${json(source[name])} as const;`),
    `export type SourceMessages = {\n${namespaces
      .map((name) => `  readonly ${name}: typeof ${name};`)
      .join('\n')}\n};`,
    `const source: SourceMessages = { ${namespaces.join(', ')} };`,
    `export const MESSAGES: Readonly<Record<${locales
      .map((locale) => `'${locale}'`)
      .join(' | ')}, SourceMessages>> = {\n${locales
      .map((locale) =>
        locale === SOURCE
          ? `  ${locale}: source,`
          : // Yapının aynı olduğunu `i18n:check` denetler; metinler farklı olduğu için tür çevrilir.
            `  ${locale}: ${json(read(locale))} as unknown as SourceMessages,`,
      )
      .join('\n')}\n};`,
    '',
  ].join('\n'),
);
