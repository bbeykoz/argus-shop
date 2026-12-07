// locales/{locale}/{namespace}.json dosyalarını tek bir TypeScript modülüne çevirir.
// JSON'u doğrudan import etmek Node ESM'de import attribute, Metro'da ise ayrı destek
// gerektirdiği için tüm ortamlarda aynı çalışan düz bir TS modülü üretiyoruz.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const localesDir = join(root, 'locales');
const outFile = join(root, 'src', 'generated', 'messages.ts');

const messages = {};
for (const locale of readdirSync(localesDir).sort()) {
  messages[locale] = {};
  for (const file of readdirSync(join(localesDir, locale)).sort()) {
    if (!file.endsWith('.json')) continue;
    const namespace = file.slice(0, -'.json'.length);
    messages[locale][namespace] = JSON.parse(readFileSync(join(localesDir, locale, file), 'utf8'));
  }
}

mkdirSync(join(root, 'src', 'generated'), { recursive: true });
writeFileSync(
  outFile,
  `// Bu dosya scripts/generate-messages.mjs tarafından üretilir. Elle düzenlemeyin.\n` +
    `export const MESSAGES = ${JSON.stringify(messages, null, 2)} as const;\n`,
);
