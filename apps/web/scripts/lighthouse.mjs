import { mkdir, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { chromium } from '@playwright/test';
import { launch } from 'chrome-launcher';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';
import { BUDGET, LISTS, PAGES, SPEED_PAGES } from './lighthouse-pages.mjs';

/**
 * Lighthouse bütçeleri (giydirme son, ADR-0110). Çalışan compose yığınına karşı koşar:
 *   pnpm --filter @argus/web lighthouse
 * Kontrast hatası ve masaüstünde aşılan LCP ya da CLS komutu kırar. Telefon profili ve baloncuk
 * farkı yalnızca raporlanır: paylaşılan CI makinesinde yavaş telefon benzetimi oynaktır.
 */
const PORT = 3000;
const RUNS = 3;
const OUT = 'lighthouse-report';

const origin = (host) => `http://${host}.localhost:${PORT}`;
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** `*.localhost` Node'da her sistemde çözülmez: bağlantı yerel adrese, `Host` başlığıyla. */
function html({ host, path }) {
  return new Promise((resolve, reject) => {
    const headers = { Host: `${host}.localhost:${PORT}` };
    get({ host: '127.0.0.1', port: PORT, path, headers }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => (body += chunk));
      response.on('end', () =>
        response.statusCode === 200
          ? resolve(body)
          : reject(new Error(`${path}: HTTP ${response.statusCode}`)),
      );
    }).on('error', reject);
  });
}

async function addresses() {
  const first = new Map();
  for (const list of LISTS) {
    const path = /href="(\/tr\/ilan\/[^"?#]+)"/.exec(await html(list))?.[1];
    if (!path) throw new Error(`${list.path}: listede ilan yok, örnek veri yüklü mü?`);
    first.set(list.name, path);
  }
  return new Map(
    PAGES.map(({ name, host, path, listing }) => [
      name,
      `${origin(host)}${path ?? first.get(listing)}`,
    ]),
  );
}

/** Tek ölçüm; her ölçüm temiz bir tarayıcıda yapılır. */
async function measure(url, categories, { config, still = false } = {}) {
  const chrome = await launch({
    chromePath: chromium.executablePath(),
    chromeFlags: [
      '--headless=new',
      '--no-sandbox',
      ...(still ? ['--force-prefers-reduced-motion'] : []),
    ],
  });
  try {
    const flags = {
      port: chrome.port,
      onlyCategories: categories,
      output: 'html',
      logLevel: 'error',
    };
    const result = await lighthouse(url, flags, config);
    if (!result || result.lhr.runtimeError) {
      throw new Error(`${url}: ${result?.lhr.runtimeError?.message ?? 'sonuç yok'}`);
    }
    return result;
  } finally {
    chrome.kill();
  }
}

async function speed(url, options) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) {
    const { audits, categories } = (await measure(url, ['performance'], options)).lhr;
    runs.push({
      lcp: audits['largest-contentful-paint'].numericValue,
      cls: audits['cumulative-layout-shift'].numericValue,
      tbt: audits['total-blocking-time'].numericValue,
      score: categories.performance.score * 100,
    });
  }
  return Object.fromEntries(
    ['lcp', 'cls', 'tbt', 'score'].map((key) => [key, median(runs.map((run) => run[key]))]),
  );
}

const show = ({ lcp, cls, tbt, score }) =>
  `puan ${Math.round(score)}, LCP ${Math.round(lcp)} ms, CLS ${cls.toFixed(3)}, TBT ${Math.round(tbt)} ms`;

const failures = [];
const lines = [];
const say = (line) => {
  console.log(line);
  lines.push(line);
};

await mkdir(OUT, { recursive: true });
const urls = await addresses();

say('## Erişilebilirlik');
for (const [name, url] of urls) {
  const { lhr, report } = await measure(url, ['accessibility'], { config: desktopConfig });
  await writeFile(`${OUT}/${name}.html`, report);
  const failed = Object.values(lhr.audits).filter((audit) => audit.score === 0);
  say(
    `- ${name}: ${Math.round(lhr.categories.accessibility.score * 100)}` +
      (failed.length > 0 ? ` (${failed.map((audit) => audit.id).join(', ')})` : ''),
  );
  for (const audit of failed) {
    for (const { node } of audit.details?.items ?? []) {
      if (!node) continue;
      say(`  - ${audit.id}: \`${node.selector}\` ${node.explanation?.replaceAll('\n', ' ') ?? ''}`);
    }
  }
  if (failed.some((audit) => audit.id === 'color-contrast')) failures.push(`${name}: kontrast`);
}

say(`\n## Hız (${RUNS} ölçümün ortancası)`);
for (const name of SPEED_PAGES) {
  const url = urls.get(name);
  const desktop = await speed(url, { config: desktopConfig });
  say(`- ${name}, masaüstü: ${show(desktop)}`);
  if (desktop.lcp >= BUDGET.lcp) failures.push(`${name}: LCP ${Math.round(desktop.lcp)} ms`);
  if (desktop.cls >= BUDGET.cls) failures.push(`${name}: CLS ${desktop.cls.toFixed(3)}`);
  say(`- ${name}, telefon: ${show(await speed(url))}`);
}

say('\n## Baloncuklar duruyorken (hareketi azalt)');
const home = urls.get('ana-sayfa');
say(`- ana-sayfa, masaüstü: ${show(await speed(home, { config: desktopConfig, still: true }))}`);
say(`- ana-sayfa, telefon: ${show(await speed(home, { still: true }))}`);

if (failures.length > 0) say(`\n## Bütçeyi aşanlar\n${failures.map((f) => `- ${f}`).join('\n')}`);
await writeFile(`${OUT}/ozet.md`, `${lines.join('\n')}\n`);
process.exitCode = failures.length > 0 ? 1 : 0;
