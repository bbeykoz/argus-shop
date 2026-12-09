/** Kod satırının izin verilen biçimi: 4–100 karakter, kontrol karakteri yok. */
const CODE = /^[^\p{Cc}]{4,100}$/u;
/** Başlık satırı olarak tanınan ilk satırlar (CSV dışa aktarmalarındaki sütun adı). */
const HEADERS = new Set(['code', 'codes', 'kod', 'kodlar', 'код', 'кодове', 'pin', 'e-pin']);

export interface ParsedCodes {
  /** Dosyadaki benzersiz geçerli kodlar (ilk görülme sırasıyla). */
  readonly codes: readonly string[];
  /** Boş ve yorum dışındaki satır sayısı. */
  readonly lines: number;
  readonly invalid: number;
  /** Aynı dosyada tekrar eden kodlar. */
  readonly repeated: number;
}

/** CSV satırının ilk alanı (tırnaklı alan ve `""` kaçışı desteklenir). */
function firstField(line: string): string {
  if (!line.startsWith('"')) return line.split(/[,;\t]/, 1)[0] ?? '';
  let value = '';
  for (let i = 1; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (line[i + 1] === '"') {
        value += '"';
        i += 1;
      } else {
        return value;
      }
    } else {
      value += char;
    }
  }
  return value;
}

/**
 * Kod listesini ayrıştırır: satır başına bir kod veya CSV'nin ilk sütunu. Boş satırlar ve `#`
 * ile başlayan yorumlar atlanır; ilk satır bilinen bir sütun adıysa başlık sayılır. Kodun
 * büyük/küçük harfi korunur (bazı kodlar harf duyarlı).
 */
export function parseCodes(text: string): ParsedCodes {
  const seen = new Set<string>();
  const codes: string[] = [];
  let lines = 0;
  let invalid = 0;
  let repeated = 0;
  const rows = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  rows.forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const code = firstField(line).trim();
    if (index === 0 && HEADERS.has(code.toLowerCase())) return;
    lines += 1;
    if (!CODE.test(code)) {
      invalid += 1;
    } else if (seen.has(code)) {
      repeated += 1;
    } else {
      seen.add(code);
      codes.push(code);
    }
  });
  return { codes, lines, invalid, repeated };
}

/** Satıcı listesinde gösterilen ipucu: son 4 karakter. */
export const codeHint = (code: string) => code.slice(-4);
