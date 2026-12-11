import { domainToUnicode } from 'node:url';

/**
 * Alan adı yardımcıları (Faz 7f, ADR-0049). Alan adları her yerde ASCII (punycode), küçük harf
 * ve sondaki nokta atılmış olarak karşılaştırılır.
 */

/**
 * İki etiketli uzantılar ("com.tr") ve ücretsiz barındırma alan adları ("netlify.app"). Kamu
 * sonek listesinin tamamı yerine taklit alan adlarında sık görülenler; listede olmayan uzantı
 * tek etiketli sayılır.
 */
const SECOND_LEVEL_SUFFIXES = new Set([
  'com.tr',
  'net.tr',
  'org.tr',
  'gen.tr',
  'biz.tr',
  'info.tr',
  'web.tr',
  'tv.tr',
  'name.tr',
  'bel.tr',
  'av.tr',
  'dr.tr',
  'edu.tr',
  'gov.tr',
  'k12.tr',
  'co.uk',
  'org.uk',
  'com.de',
  'com.ru',
  'com.ua',
  'co.com',
  // Ücretsiz barındırma: her alt alan adı ayrı kişinindir; engel bütün hizmete yayılmasın.
  'github.io',
  'gitlab.io',
  'web.app',
  'firebaseapp.com',
  'netlify.app',
  'vercel.app',
  'pages.dev',
  'workers.dev',
  'herokuapp.com',
  'onrender.com',
  'appspot.com',
  'azurewebsites.net',
  'blogspot.com',
  'wixsite.com',
  'weebly.com',
  'glitch.me',
  'ngrok.io',
  'ngrok-free.app',
  '000webhostapp.com',
]);

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/**
 * Bağlantı veya çıplak alan adından host: şema, kullanıcı bilgisi, port, yol atılır; IDN
 * punycode'a çevrilir. IP adresi, noktasız ad veya geçersiz girdi için null.
 */
export function normalizeHost(raw: string): string | null {
  const value = raw.trim();
  if (!value || value.length > 2048) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(value) ? value : `https://${value}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host.includes('.') || host.startsWith('[') || IPV4.test(host)) return null;
  if (host.length > 253) return null;
  return host;
}

/** Uzantı ("com.tr", "com") ve kayıtlı alan adı ("argus.com.tr"). */
export function splitDomain(host: string): { readonly label: string; readonly suffix: string } {
  const labels = host.split('.');
  const lastTwo = labels.slice(-2).join('.');
  const suffixSize = labels.length > 2 && SECOND_LEVEL_SUFFIXES.has(lastTwo) ? 2 : 1;
  const suffix = labels.slice(-suffixSize).join('.');
  const label = labels.at(-suffixSize - 1) ?? '';
  return { label, suffix };
}

/** Kayıtlı alan adı: "odeme.argus-pay.com.tr" → "argus-pay.com.tr". */
export function registrableDomain(host: string): string {
  const { label, suffix } = splitDomain(host);
  return label ? `${label}.${suffix}` : suffix;
}

/** Kayıtlı alan adının solundaki etiketler ("argus.com.tr.evil.xyz" → "argus.com.tr"). */
export function subdomainPart(host: string): string {
  const registrable = registrableDomain(host);
  return host.length > registrable.length ? host.slice(0, -registrable.length - 1) : '';
}

/** Resmî alan adı veya alt alan adı mı. */
export function isOfficialHost(host: string, official: readonly string[]): boolean {
  return official.some((d) => host === d || host.endsWith(`.${d}`));
}

/** Gösterim biçimi: punycode alan adı Unicode'a çevrilir ("xn--rgus-53d.com" → "аrgus.com"). */
export function displayDomain(domain: string): string {
  return domainToUnicode(domain) || domain;
}

/** Punycode'a çevirir; geçersizse null. */
export function toAscii(domain: string): string | null {
  try {
    return new URL(`https://${domain}`).hostname;
  } catch {
    return null;
  }
}
