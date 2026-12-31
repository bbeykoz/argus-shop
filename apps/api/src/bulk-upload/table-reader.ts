import type { Locale } from '@argus/types';
import { strFromU8, unzipSync } from 'fflate';
import { CsvError, parseCsv } from '../catalog/csv.js';

/** Hücre: Excel sayıyı sayı olarak verir, CSV ve metin hücresi yazıldığı gibi gelir. */
export type Cell = string | number;

export interface TableRow {
  /** Dosyadaki satır numarası (satıcıya hatanın yerini söyler). */
  readonly line: number;
  readonly cells: readonly Cell[];
}

/** Dosya okunamadı: tablo değil, şifreli ya da bozuk. */
export class UnreadableTable extends Error {}

/** Sıkıştırılmış dosyanın açılmış hali bundan büyükse okunmaz (zip bombası). */
const MAX_XML = 24 * 1024 * 1024;
const MAX_COLUMNS = 200;
/** Bundan uzun metin zaten hiçbir alana sığmaz; bundan sonraki satırlar sınırı çoktan aşmıştır. */
const MAX_CELL = 10_000;
const MAX_ROWS = 5_000;

/** .xlsx ya da CSV: uzantıya değil içeriğe bakılır. */
export function readTable(file: Uint8Array, locale: Locale): TableRow[] {
  try {
    return file[0] === 0x50 && file[1] === 0x4b ? readXlsx(file) : readCsv(file, locale);
  } catch (error) {
    if (error instanceof UnreadableTable) throw error;
    // Bozuk zip, geçersiz UTF-8 ve kapanmayan tırnak satıcı için aynıdır: dosya okunamıyor.
    throw new UnreadableTable(error instanceof CsvError ? error.message : 'table', {
      cause: error,
    });
  }
}

// --- CSV ---------------------------------------------------------------------------------------

/** Excel'in eski kaydetme biçimi: UTF-8 değilse dilin Windows kod sayfası. */
const LEGACY: Readonly<Record<Locale, string>> = {
  tr: 'windows-1254',
  bg: 'windows-1251',
  en: 'windows-1252',
};

function decode(file: Uint8Array, locale: Locale): string {
  if (file[0] === 0xff && file[1] === 0xfe) return new TextDecoder('utf-16le').decode(file);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(file);
  } catch {
    return new TextDecoder(LEGACY[locale]).decode(file);
  }
}

/** Başlık satırında en çok geçen ayırıcı: Türkçe ve Bulgarca Excel noktalı virgül yazar. */
export function csvDelimiter(text: string): ',' | ';' | '\t' {
  const head = text.split(/\r?\n/, 1)[0]!.replace(/"[^"]*"/g, '');
  const count = (char: string) => head.split(char).length;
  return ([';', '\t', ','] as const).reduce((best, char) =>
    count(char) > count(best) ? char : best,
  );
}

function readCsv(file: Uint8Array, locale: Locale): TableRow[] {
  const text = decode(file, locale);
  // Metin olmayan dosya (resim, eski .xls) tek hücrelik tablo gibi okunmasın.
  if (text.includes('\u0000')) throw new UnreadableTable('binary');
  return parseCsv(text, csvDelimiter(text))
    .map((cells, index) => ({
      line: index + 1,
      cells: cells.map((cell) => cell.trim().slice(0, MAX_CELL)),
    }))
    .filter(filled)
    .slice(0, MAX_ROWS);
}

const filled = ({ cells }: TableRow) => cells.some((cell) => cell !== '');

// --- Excel -------------------------------------------------------------------------------------

const ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function unescapeXml(text: string): string {
  return text
    .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (whole, name: string) => {
      if (!name.startsWith('#')) return ENTITIES[name] ?? whole;
      const code =
        name[1]?.toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/_x000D_/g, '');
}

const attribute = (tag: string, name: string): string | undefined =>
  new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag)?.[1];

/**
 * `<tag …>…</tag>` ögeleri sırayla. Düzenli ifade değil tek geçiştir: kapanmayan etiketlerle dolu
 * bir dosya okumayı uzatamaz.
 */
function* elements(xml: string, tag: string): Generator<{ attrs: string; inner: string }> {
  const open = `<${tag}`;
  const close = `</${tag}>`;
  let at = 0;
  for (;;) {
    const start = xml.indexOf(open, at);
    if (start === -1) return;
    const name = start + open.length;
    // `<c` ararken `<cols` atlanır.
    if (!/[\s/>]/.test(xml[name] ?? ' ')) {
      at = name;
      continue;
    }
    const end = xml.indexOf('>', name);
    if (end === -1) return;
    if (xml[end - 1] === '/') {
      yield { attrs: xml.slice(name, end - 1), inner: '' };
      at = end + 1;
      continue;
    }
    const stop = xml.indexOf(close, end);
    if (stop === -1) return;
    yield { attrs: xml.slice(name, end), inner: xml.slice(end + 1, stop) };
    at = stop + close.length;
  }
}

/** `<is>` veya `<si>` içindeki metin parçaları; okunuş (`rPh`) atlanır. */
function richText(xml: string): string {
  const [head = '', ...rest] = xml.split('<rPh');
  const visible = [
    head,
    ...rest.map((part) => {
      const end = part.indexOf('</rPh>');
      return end === -1 ? '' : part.slice(end + 6);
    }),
  ].join('');
  return [...elements(visible, 't')]
    .map(({ inner }) => unescapeXml(inner))
    .join('')
    .slice(0, MAX_CELL);
}

function columnIndex(ref: string | undefined): number | null {
  const letters = /^[A-Z]{1,3}/.exec(ref ?? '')?.[0];
  if (!letters) return null;
  return [...letters].reduce((sum, char) => sum * 26 + char.charCodeAt(0) - 64, 0) - 1;
}

/** İlk sayfanın dosyası; çalışma kitabı alışılmış adlarla yazılmamış olabilir. */
function firstSheet(files: Readonly<Record<string, string>>): string | undefined {
  const [sheet] = elements(files['xl/workbook.xml'] ?? '', 'sheet');
  const id = attribute(sheet?.attrs ?? '', 'r:id');
  for (const { attrs } of elements(files['xl/_rels/workbook.xml.rels'] ?? '', 'Relationship')) {
    if (id === undefined || attribute(attrs, 'Id') !== id) continue;
    const target = attribute(attrs, 'Target') ?? '';
    return files[target.startsWith('/') ? target.slice(1) : `xl/${target}`];
  }
  return files['xl/worksheets/sheet1.xml'];
}

function readXlsx(file: Uint8Array): TableRow[] {
  let total = 0;
  const entries = unzipSync(file, {
    filter: ({ name, originalSize }) => {
      if (
        !/^xl\/(?:workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/[^/]+\.xml)$/.test(
          name,
        )
      ) {
        return false;
      }
      total += originalSize;
      if (total > MAX_XML) throw new UnreadableTable('too large');
      return true;
    },
  });
  const files = Object.fromEntries(
    // Bazı programlar etiketlere ad alanı öneki koyar (`<x:row>`).
    Object.entries(entries).map(([name, bytes]) => [
      name,
      strFromU8(bytes).replace(/<(\/?)[A-Za-z][\w.-]*:/g, '<$1'),
    ]),
  );
  const sheet = firstSheet(files);
  if (sheet === undefined) throw new UnreadableTable('no sheet');
  const shared = [...elements(files['xl/sharedStrings.xml'] ?? '', 'si')].map(({ inner }) =>
    richText(inner),
  );

  const rows: TableRow[] = [];
  let line = 0;
  for (const row of elements(sheet, 'row')) {
    if (rows.length >= MAX_ROWS) break;
    line = Number(attribute(row.attrs, 'r')) || line + 1;
    const cells: Cell[] = [];
    let next = 0;
    for (const { attrs, inner } of elements(row.inner, 'c')) {
      const index = columnIndex(attribute(attrs, 'r')) ?? next;
      next = index + 1;
      if (index >= MAX_COLUMNS) continue;
      while (cells.length < index) cells.push('');
      cells[index] = cellValue(attribute(attrs, 't'), inner, shared);
    }
    const read = { line, cells };
    if (filled(read)) rows.push(read);
  }
  return rows;
}

function cellValue(type: string | undefined, inner: string, shared: readonly string[]): Cell {
  if (type === 'inlineStr') return richText(inner).trim();
  const [value] = elements(inner, 'v');
  const raw = unescapeXml(value?.inner ?? '')
    .trim()
    .slice(0, MAX_CELL);
  if (raw === '' || type === 'e') return '';
  if (type === 's') return (shared[Number(raw)] ?? '').trim();
  if (type === 'str' || type === 'b' || type === 'd') return raw;
  const number = Number(raw);
  return Number.isFinite(number) ? number : raw;
}
