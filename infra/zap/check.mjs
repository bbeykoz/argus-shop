// ZAP JSON raporlarını kabul listesine göre değerlendirir (ADR-0080). Orta (2) ve yüksek (3)
// riskli, kabul edilmemiş bulgu varsa çıkış kodu 1. Kullanım: node check.mjs accepted.tsv *.json
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

const [acceptedFile, ...reports] = process.argv.slice(2);
if (!acceptedFile || reports.length === 0) {
  console.error('kullanım: node check.mjs accepted.tsv rapor.json…');
  process.exit(2);
}

/** `eklenti<TAB>hedef(* = tümü)<TAB>gerekçe`; `#` ile başlayan satır yorum. */
const accepted = readFileSync(acceptedFile, 'utf8')
  .split('\n')
  .filter((line) => line.trim() && !line.startsWith('#'))
  .map((line) => {
    const [plugin, target, ...reason] = line.split('\t');
    if (!plugin || !target || reason.join('').trim() === '') {
      throw new Error(`Gerekçesiz kabul satırı: ${line}`);
    }
    return { plugin: plugin.trim(), target: target.trim() };
  });

const RISK = ['bilgi', 'düşük', 'orta', 'yüksek'];
let failures = 0;
for (const file of reports) {
  const target = basename(file, '.json');
  const report = JSON.parse(readFileSync(file, 'utf8'));
  for (const site of report.site ?? []) {
    for (const alert of site.alerts ?? []) {
      const risk = Number(alert.riskcode);
      const ok = accepted.some(
        (a) => a.plugin === String(alert.pluginid) && (a.target === '*' || a.target === target),
      );
      const line = `${target}: [${RISK[risk]}] ${alert.pluginid} ${alert.name} (${alert.count} adres)`;
      if (risk >= 2 && !ok) {
        failures += 1;
        console.log(`HATA  ${line}`);
      } else if (risk >= 1) {
        console.log(`${ok ? 'KABUL' : 'NOT  '} ${line}`);
      }
    }
  }
}
console.log(
  failures === 0 ? 'ZAP: kabul edilmemiş orta/yüksek bulgu yok.' : `ZAP: ${failures} bulgu.`,
);
process.exit(failures === 0 ? 0 : 1);
