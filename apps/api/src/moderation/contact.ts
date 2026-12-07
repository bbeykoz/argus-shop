/**
 * İletişim bilgisi tespiti (ADR-0014): telefon, IBAN, e-posta, bağlantı ve sosyal medya
 * kullanıcı adı. Platform dışı ödemeye ve dolandırıcılığa giden yol budur (CLAUDE.md 1.3).
 * İlan metinlerinde ve fotoğraf yazılarında (OCR) kullanılır; Faz 4'te mesajlarda da.
 *
 * TR ve BG biçimleri her iki markette de aranır (Bulgaristan'daki Türkçe konuşan kullanıcılar).
 * Amaç yanlış pozitifi düşük tutmaktır: tarih, fiyat, kilometre ve beden dizileri telefon sayılmaz.
 */
export type ContactKind = 'phone' | 'iban' | 'email' | 'link' | 'social';

export interface ContactHit {
  readonly kind: ContactKind;
  /** Bulunan değer (sadeleşmiş). Kaydedilmez; yalnızca test ve maskeleme için. */
  readonly value: string;
}

export function findContacts(text: string): ContactHit[] {
  const prepared = text
    .normalize('NFKC')
    .replace(/[\u00AD\u200B-\u200F\u2060-\u2064\uFEFF]/g, '')
    .toLowerCase();
  const hits: ContactHit[] = [];
  let rest = prepared;
  // Sıra: e-posta ve bağlantı önce bulunup metinden çıkarılır; içlerindeki rakamlar telefon,
  // "@ad" kısmı kullanıcı adı sayılmaz.
  rest = take(rest, EMAIL, (m) => hits.push({ kind: 'email', value: m[0]! }));
  rest = take(rest, EMAIL_WORDS, (m) => {
    if (MAIL_TLDS.has(m[3]!)) hits.push({ kind: 'email', value: m[0]! });
  });
  rest = take(rest.replace(DOT_WORD, '.'), LINK, (m) => hits.push({ kind: 'link', value: m[0]! }));
  rest = take(
    rest,
    IBAN_CANDIDATE,
    (m) => {
      const iban = ibanOf(m);
      if (iban) hits.push({ kind: 'iban', value: iban });
    },
    (m) => ibanOf(m) !== null,
  );
  if (!hits.some((h) => h.kind === 'iban')) {
    const keyword = IBAN_KEYWORD.exec(rest);
    if (keyword) hits.push({ kind: 'iban', value: keyword[0]!.replace(/\D/g, '') });
  }
  for (const value of phones(rest)) hits.push({ kind: 'phone', value });
  rest = take(rest, SOCIAL_LABEL, (m) => hits.push({ kind: 'social', value: m[0]!.trim() }));
  take(rest, HANDLE, (m) => hits.push({ kind: 'social', value: m[0]! }));
  return hits;
}

/**
 * Eşleşmeleri işler ve metinden çıkarır (yerine ayırıcı koyar). `keep` verilirse yalnızca onun
 * kabul ettiği eşleşmeler çıkarılır.
 */
function take(
  text: string,
  pattern: RegExp,
  each: (m: readonly string[]) => void,
  keep: (m: readonly string[]) => boolean = () => true,
): string {
  return text.replace(pattern, (...args: unknown[]) => {
    const match = args.slice(0, -2) as string[];
    if (!keep(match)) return match[0]!;
    each(match);
    return ' | ';
  });
}

// --- E-posta, bağlantı, kullanıcı adı ---------------------------------------------------------

const EMAIL = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,24}/g;
const AT_WORD = String.raw`(?:\(at\)|\[at\]|\{at\}|\bat\b|\bet\b|(?<!\p{L})(?:маймунка|кльомба)(?!\p{L}))`;
const DOT_WORD_SRC = String.raw`(?:\(dot\)|\[dot\]|\{dot\}|\(nokta\)|\bdot\b|\bnokta\b|(?<!\p{L})точка(?!\p{L}))`;
/** "ali (at) gmail (dot) com", "ali et gmail nokta com". Yalnızca bilinen uzantılarla. */
const EMAIL_WORDS = new RegExp(
  String.raw`([a-z0-9._%+-]{2,})\s*${AT_WORD}\s*([a-z0-9-]{2,})\s*(?:\.|${DOT_WORD_SRC})\s*([a-z]{2,6})\b`,
  'gu',
);
const MAIL_TLDS = new Set(['com', 'net', 'org', 'bg', 'tr', 'eu', 'io', 'info', 'abv']);
const DOT_WORD = new RegExp(String.raw`\s*(?:\(dot\)|\[dot\]|\{dot\}|\(nokta\))\s*`, 'g');
const TLDS = [
  'com',
  'net',
  'org',
  'info',
  'biz',
  'io',
  'me',
  'co',
  'bg',
  'tr',
  'eu',
  'xyz',
  'shop',
  'store',
  'online',
  'site',
  'app',
  'link',
  'ly',
  'gl',
  'gg',
  'ru',
];
// Alan adı en az bir harf içerir ("1600.cc" motor hacmi bağlantı değildir).
const LINK = new RegExp(
  String.raw`https?:\/\/\S+|\bwww\.\S+|\b(?=[a-z0-9-]*[a-z])[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.(?:${TLDS.join('|')})\b(?:\.(?:tr|bg))?(?:\/\S*)?`,
  'g',
);
const SOCIAL_LABEL =
  /(?:^|[^\p{L}])(?:instagram|insta|ig|telegram|tg|viber|whatsapp|wp|facebook|fb|tiktok|snapchat|snap|инстаграм|телеграм|вайбър|фейсбук)\s*[:=]\s*@?[a-z0-9_.]{3,30}/gu;
const HANDLE = /(?<![\p{L}\p{N}@.])@[a-z0-9_][a-z0-9_.]{2,29}/gu;

// --- IBAN ---------------------------------------------------------------------------------

/** Ülke koduna göre IBAN uzunluğu (TR, BG ve yakın ülkeler). */
const IBAN_LENGTHS: Readonly<Record<string, number>> = {
  TR: 26,
  BG: 22,
  DE: 22,
  GB: 22,
  GR: 27,
  RO: 24,
  AT: 20,
  NL: 18,
  BE: 16,
  FR: 27,
  IT: 27,
  ES: 24,
  CY: 28,
  PL: 28,
  CH: 21,
  LT: 20,
  MK: 19,
  RS: 22,
};
/** Ülke kodu, denetim basamakları ve ülkenin IBAN uzunluğu kadar (fazlası kesilir) karakter. */
const IBAN_CANDIDATE = /\b([a-z]{2})\s?(\d{2})((?:[ -]?[a-z0-9]){10,32})/g;
/** "IBAN: 0006 1005 ..." gibi ülke kodu veya denetim basamağı hatalı yazılmış olsa da. */
const IBAN_KEYWORD = /\biban\b[\s:.-]*(?:[a-z]{2})?(?:[ .-]?\d){12,}/;

function ibanOf(m: readonly string[]): string | null {
  const country = m[1]!.toUpperCase();
  const length = IBAN_LENGTHS[country];
  if (!length) return null;
  const iban = (country + m[2]! + m[3]!.replace(/[\s-]/g, '')).toUpperCase().slice(0, length);
  return iban.length === length && validIban(iban) ? iban : null;
}

/** ISO 13616 mod-97 denetimi. */
export function validIban(iban: string): boolean {
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const char of rearranged) {
    const value = /\d/.test(char) ? char : String(char.charCodeAt(0) - 55);
    for (const digit of value) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

// --- Telefon --------------------------------------------------------------------------------

/** Tarih (gg.aa.yyyy, gg/aa/yy) telefon parçası sayılmaz. */
const DATE = /\b\d{1,2}[./-]\d{1,2}[./-](?:\d{4}|\d{2})\b/g;
/** Rakam grubu: önünde + olabilir. Harf "o" rakamların arasında sıfır sayılır (O532). */
const GROUP = /\+?\d+/g;
/** Aynı numaranın grupları arasında en fazla üç ayırıcı karakter. */
const GAP = /^[ ().\-/]{0,3}$/;
const MAX_DIGITS = 15;

function phones(text: string): string[] {
  const cleaned = text
    .replace(DATE, ' | ')
    .replace(/(?<=\d[ .-]?|^|[^\p{L}])[oо](?=[ .-]?\d)/gu, '0');
  const runs: { digits: string; plus: boolean }[][] = [];
  let current: { digits: string; plus: boolean }[] = [];
  let lastEnd = -1;
  for (const m of cleaned.matchAll(GROUP)) {
    const start = m.index;
    const gap = lastEnd < 0 ? '' : cleaned.slice(lastEnd, start);
    if (lastEnd >= 0 && (!GAP.test(gap) || m[0].startsWith('+'))) {
      runs.push(current);
      current = [];
    }
    current.push({ digits: m[0].replace('+', ''), plus: m[0].startsWith('+') });
    lastEnd = start + m[0].length;
  }
  if (current.length > 0) runs.push(current);

  const found = new Set<string>();
  for (const run of runs) {
    // Ardışık grupların her birleşimi denenir: "0532 123 45 67 0533 ..." iki numara verir,
    // ama tek parça uzun bir sayı (IMEI, seri numarası) bölünmez.
    for (let i = 0; i < run.length; i += 1) {
      let digits = '';
      for (let j = i; j < run.length; j += 1) {
        digits += run[j]!.digits;
        if (digits.length > MAX_DIGITS) break;
        if (isPhone(digits, run[i]!.plus)) found.add(digits);
      }
    }
  }
  return [...found];
}

function isPhone(digits: string, plus: boolean): boolean {
  const international = plus || digits.startsWith('00');
  if (international) {
    const number = digits.startsWith('00') ? digits.slice(2) : digits;
    if (number.startsWith('90')) return /^(?:[2-58]\d{9})$/.test(number.slice(2));
    if (number.startsWith('359')) return /^\d{8,9}$/.test(number.slice(3));
    return number.length >= 8 && number.length <= MAX_DIGITS;
  }
  return (
    // TR: cep (0)5xx xxx xx xx, 90 5xx...; sabit 0212..., 0850...
    /^0?5[0-59]\d{8}$/.test(digits) ||
    /^905\d{9}$/.test(digits) ||
    /^0[2-4]\d{9}$/.test(digits) ||
    /^08[58]0\d{7}$/.test(digits) ||
    // BG: cep (0)87/88/89/98/99 + 7 rakam, Sofya sabit 02 + 7 rakam.
    /^0?(?:8[7-9]|9[89])\d{7}$/.test(digits) ||
    /^02\d{7}$/.test(digits)
  );
}
