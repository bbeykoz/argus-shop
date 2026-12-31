import { execFile } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { get } from 'node:http';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { chromium } from '@playwright/test';
import { BUDGET, LISTS, PAGES, SPEED_PAGES } from './lighthouse-pages.mjs';

/**
 * Lighthouse bütçeleri (giydirme son, ADR-0110). Çalışan compose yığınına karşı koşar:
 *   pnpm --filter @argus/web lighthouse
 * Kontrast hatası ve masaüstünde aşılan LCP ya da CLS komutu kırar. Telefon profili ve baloncuk
 * farkı yalnızca raporlanır: paylaşılan CI makinesinde yavaş telefon benzetimi oynaktır.
 */
const PORT = 3000;
const RUNS = 3;
/** Erişilebilirlik hızdan etkilenmez: sayfalar yan yana ölçülür. Hız ölçümü tek tektir. */
const SIDE_BY_SIDE = 4;
/** Tarayıcı izi bazen boş gelir (NO_NAVSTART); sayfanın hatası değildir, ölçüm yinelenir. */
const TRIES = 3;
const OUT = 'lighthouse-report';
const CLI = fileURLToPath(import.meta.resolve('lighthouse/cli/index.js'));

const run = promisify(execFile);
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

/** Tek ölçüm: temiz bir tarayıcı ve ayrı süreç (Lighthouse aynı süreçte yan yana koşamaz). */
async function measureOnce(name, url, category, { phone = false, still = false }) {
  const chrome = ['--headless=new', '--no-sandbox'];
  if (still) chrome.push('--force-prefers-reduced-motion');
  const args = [
    CLI,
    url,
    '--quiet',
    '--no-enable-error-reporting',
    `--only-categories=${category}`,
    '--output=json',
    '--output=html',
    `--output-path=${OUT}/${name}`,
    `--chrome-flags=${chrome.join(' ')}`,
    ...(phone ? [] : ['--preset=desktop']),
  ];
  const env = { ...process.env, CHROME_PATH: chromium.executablePath() };
  await run(process.execPath, args, { env, timeout: 120_000 });
  const lhr = JSON.parse(await readFile(`${OUT}/${name}.report.json`, 'utf8'));
  if (lhr.runtimeError) throw new Error(lhr.runtimeError.message);
  return lhr;
}

async function measure(name, url, category, options = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await measureOnce(name, url, category, options);
    } catch (error) {
      if (attempt === TRIES) throw error;
      console.log(`  (${name} yeniden ölçülüyor: ${error.message.split('\n')[0]})`);
    }
  }
}

async function speed(name, url, options) {
  const runs = [];
  for (let i = 0; i < RUNS; i++) {
    const { audits, categories } = await measure(`hiz-${name}`, url, 'performance', options);
    runs.push({
      lcp: audits['largest-contentful-paint'].numericValue,
      cls: audits['cumulative-layout-shift'].numericValue,
      tbt: audits['total-blocking-time'].numericValue,
      score: categories.performance.score * 100,
    });
  }
  return Object.fromEntries(
    ['lcp', 'cls', 'tbt', 'score'].map((key) => [key, median(runs.map((one) => one[key]))]),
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

/** Kontrast ve diğer erişilebilirlik denetimleri; sonuçlar sayfa sırasıyla yazılır. */
async function accessibility(urls) {
  const queue = [...urls];
  const results = new Map();
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, url] = next;
      results.set(name, await measure(name, url, 'accessibility'));
    }
  };
  await Promise.all(Array.from({ length: SIDE_BY_SIDE }, worker));
  for (const name of urls.keys()) {
    const { audits, categories } = results.get(name);
    const failed = Object.values(audits).filter((audit) => audit.score === 0);
    const ids = failed.map((audit) => audit.id).join(', ');
    say(`- ${name}: ${Math.round(categories.accessibility.score * 100)}${ids ? ` (${ids})` : ''}`);
    for (const audit of failed) {
      for (const { node } of audit.details?.items ?? []) {
        if (!node) continue;
        const why = node.explanation?.replaceAll('\n', ' ') ?? '';
        say(`  - ${audit.id}: \`${node.selector}\` ${why}`);
      }
    }
    if (audits['color-contrast'].score !== 1) failures.push(`${name}: kontrast`);
  }
}

async function speeds(urls) {
  for (const name of SPEED_PAGES) {
    const url = urls.get(name);
    const desktop = await speed(`${name}-masaustu`, url);
    say(`- ${name}, masaüstü: ${show(desktop)}`);
    if (desktop.lcp >= BUDGET.lcp) failures.push(`${name}: LCP ${Math.round(desktop.lcp)} ms`);
    if (desktop.cls >= BUDGET.cls) failures.push(`${name}: CLS ${desktop.cls.toFixed(3)}`);
    say(`- ${name}, telefon: ${show(await speed(`${name}-telefon`, url, { phone: true }))}`);
  }
}

/** Lighthouse, sayfadan silinmiş öğeyi adlandırmaz: telefonda en büyük öğe adayları tek tek. */
async function largestOnPhone(url) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 412, height: 823 } });
  await page.addInitScript(() => {
    globalThis.largest = [];
    new PerformanceObserver((list) => {
      for (const { startTime, size, url: source, element } of list.getEntries()) {
        const what = element
          ? `${element.tagName.toLowerCase()}.${element.className} "${element.textContent.trim().slice(0, 60)}"`
          : 'silinmiş öğe';
        globalThis.largest.push(`${Math.round(startTime)} ms, ${size} px²: ${what} ${source}`);
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1_500);
  for (const line of await page.evaluate(() => globalThis.largest)) say(`- ${line}`);
  await browser.close();
}

async function stillBubbles(home) {
  const desktop = await speed('durgun-masaustu', home, { still: true });
  say(`- ana-sayfa, masaüstü: ${show(desktop)}`);
  const phone = await speed('durgun-telefon', home, { still: true, phone: true });
  say(`- ana-sayfa, telefon: ${show(phone)}`);
}

await mkdir(OUT, { recursive: true });
try {
  const urls = await addresses();
  say('## Erişilebilirlik');
  await accessibility(urls);
  say(`\n## Hız (${RUNS} ölçümün ortancası)`);
  await speeds(urls);
  say('\n## Baloncuklar duruyorken (hareketi azalt)');
  await stillBubbles(urls.get('ana-sayfa'));
  for (const name of ['ana-sayfa', 'dunya-oyun']) {
    say(`\n## Telefonda en büyük öğe: ${name}`);
    await largestOnPhone(urls.get(name));
  }
} finally {
  if (failures.length > 0) {
    say(`\n## Bütçeyi aşanlar\n${failures.map((one) => `- ${one}`).join('\n')}`);
  }
  await writeFile(`${OUT}/ozet.md`, `${lines.join('\n')}\n`);
}
process.exitCode = failures.length > 0 ? 1 : 0;
