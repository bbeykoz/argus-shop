import { strToU8, zipSync } from 'fflate';

/**
 * Küçük, bağımlılıksız .xlsx yazıcı (Office Open XML, ADR-0054). Yalnızca rapor ihtiyacı:
 * birden çok sayfa, kalın başlık satırı (dondurulmuş, süzgeçli), metin, tam sayı, para, tarih
 * ve yüzde hücreleri. Metinler satır içi dizedir; formül yazılmaz, bu yüzden `=` ile başlayan
 * kullanıcı metni formül olarak çalışmaz.
 */
export type CellValue = string | number | null;
export type ColumnType = 'text' | 'integer' | 'money' | 'date' | 'percent';

export interface Column {
  readonly header: string;
  readonly type: ColumnType;
  /** Karakter cinsinden genişlik. */
  readonly width?: number;
  /** Kullanıcının dolduracağı sütun: başlığı renkli. */
  readonly fill?: boolean;
  /** Açılır liste: seçenekleri başka sayfanın sütununda (ilk satırı başlık) duran değerler. */
  readonly choices?: { readonly sheet: string; readonly column: number; readonly count: number };
}
/** Açılır listenin geçerli olduğu satır sayısı. */
const CHOICE_ROWS = 1000;

export interface Sheet {
  readonly name: string;
  readonly columns: readonly Column[];
  /**
   * Hücre değerleri: `money` alt birim (kuruş/cent) tam sayısı, `date` `yyyy-aa-gg` metni,
   * `percent` oran (0,05 = %5).
   */
  readonly rows: readonly (readonly CellValue[])[];
}

export interface WorkbookOptions {
  /** Para biçimindeki simge (₺, €). */
  readonly currencySymbol: string;
}

const STYLE = { text: 0, header: 1, money: 2, date: 3, integer: 4, percent: 5, fill: 6 } as const;
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
// XML 1.0'da geçersiz denetim karakterleri.
// eslint-disable-next-line no-control-regex
const INVALID_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g;
const MAX_TEXT = 32_767;

export function columnName(index: number): string {
  let name = '';
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    name = String.fromCharCode(65 + rem) + name;
    n = Math.floor((n - 1) / 26);
  }
  return name;
}

export function escapeXml(value: string): string {
  return value
    .replace(INVALID_XML, '')
    .slice(0, MAX_TEXT)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Sayfa adı: en çok 31 karakter, `[]:*?/\` yok, benzersiz. */
export function sheetNames(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((raw, index) => {
    const base =
      raw
        .replace(/[[\]:*?/\\]/g, ' ')
        .trim()
        .slice(0, 31) || `Sheet${index + 1}`;
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) {
      name = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
    }
    used.add(name.toLowerCase());
    return name;
  });
}

/** `yyyy-aa-gg` → Excel seri günü (1900 tarih sistemi). */
export function excelDay(day: string): number | null {
  const match = ISO_DAY.exec(day);
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Math.round((ms - EXCEL_EPOCH) / 86_400_000);
}

function cell(ref: string, value: CellValue, type: ColumnType): string {
  if (value === null || value === '') return '';
  if (typeof value === 'string' && type !== 'date') {
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  }
  if (type === 'date') {
    const serial = typeof value === 'string' ? excelDay(value) : value;
    if (serial === null) return '';
    return `<c r="${ref}" s="${STYLE.date}"><v>${serial}</v></c>`;
  }
  const number = value as number;
  if (!Number.isFinite(number)) return '';
  switch (type) {
    case 'money':
      // Alt birimden ana birime: gösterim içindir, tutarın kendisi defterde tam sayıdır.
      return `<c r="${ref}" s="${STYLE.money}"><v>${number / 100}</v></c>`;
    case 'percent':
      return `<c r="${ref}" s="${STYLE.percent}"><v>${number}</v></c>`;
    case 'integer':
      return `<c r="${ref}" s="${STYLE.integer}"><v>${Math.trunc(number)}</v></c>`;
    default:
      return `<c r="${ref}"><v>${number}</v></c>`;
  }
}

function validations(columns: readonly Column[]): string {
  const rules = columns.flatMap(({ choices }, i) => {
    if (!choices || choices.count === 0) return [];
    const from = columnName(choices.column);
    const source = `'${choices.sheet.replace(/'/g, "''")}'!$${from}$2:$${from}$${choices.count + 1}`;
    const target = columnName(i);
    // Listede olmayan değer yazılabilir: ayrıntılı hatayı yükleme önizlemesi söyler.
    return `<dataValidation type="list" allowBlank="1" showErrorMessage="0" sqref="${target}2:${target}${CHOICE_ROWS + 1}"><formula1>${escapeXml(source)}</formula1></dataValidation>`;
  });
  return rules.length > 0
    ? `<dataValidations count="${rules.length}">${rules.join('')}</dataValidations>`
    : '';
}

function worksheet(sheet: Sheet): string {
  const last = columnName(Math.max(0, sheet.columns.length - 1));
  const cols = sheet.columns
    .map(
      (c, i) =>
        `<col min="${i + 1}" max="${i + 1}" width="${c.width ?? Math.max(10, c.header.length + 2)}" customWidth="1"/>`,
    )
    .join('');
  const header = sheet.columns
    .map(
      (c, i) =>
        `<c r="${columnName(i)}1" t="inlineStr" s="${c.fill ? STYLE.fill : STYLE.header}"><is><t xml:space="preserve">${escapeXml(c.header)}</t></is></c>`,
    )
    .join('');
  const rows = sheet.rows
    .map((row, r) => {
      const cells = sheet.columns
        .map((c, i) => cell(`${columnName(i)}${r + 2}`, row[i] ?? null, c.type))
        .join('');
      return `<row r="${r + 2}">${cells}</row>`;
    })
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<sheetViews><sheetView workbookViewId="0">' +
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    '</sheetView></sheetViews>' +
    `<cols>${cols}</cols>` +
    `<sheetData><row r="1">${header}</row>${rows}</sheetData>` +
    `<autoFilter ref="A1:${last}${sheet.rows.length + 1}"/>` +
    validations(sheet.columns) +
    '</worksheet>'
  );
}

function styles(symbol: string): string {
  const money = escapeXml(
    `#,##0.00 "${symbol.replace(/"/g, '')}";-#,##0.00 "${symbol.replace(/"/g, '')}"`,
  );
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<numFmts count="3"><numFmt numFmtId="164" formatCode="${money}"/>` +
    '<numFmt numFmtId="165" formatCode="dd\\.mm\\.yyyy"/>' +
    '<numFmt numFmtId="166" formatCode="0.00%"/></numFmts>' +
    '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font>' +
    '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="3"><fill><patternFill patternType="none"/></fill>' +
    '<fill><patternFill patternType="gray125"/></fill>' +
    '<fill><patternFill patternType="solid"><fgColor rgb="FFFFD8A8"/></patternFill></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="7">' +
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
    '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>' +
    '</cellXfs>' +
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
    '</styleSheet>'
  );
}

export function buildXlsx(sheets: readonly Sheet[], options: WorkbookOptions): Uint8Array {
  if (sheets.length === 0) throw new RangeError('En az bir sayfa gerekli');
  const names = sheetNames(sheets.map((s) => s.name));
  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets
          .map(
            (_, i) =>
              `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
          )
          .join('') +
        '</Types>',
    ),
    '_rels/.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        '</Relationships>',
    ),
    'xl/workbook.xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        names
          .map(
            (name, i) => `<sheet name="${escapeXml(name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
          )
          .join('') +
        '</sheets><definedNames>' +
        sheets
          .map((sheet, i) => {
            const last = columnName(Math.max(0, sheet.columns.length - 1));
            const quoted = `'${names[i]!.replace(/'/g, "''")}'`;
            return `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${escapeXml(
              `${quoted}!$A$1:$${last}$${sheet.rows.length + 1}`,
            )}</definedName>`;
          })
          .join('') +
        '</definedNames></workbook>',
    ),
    'xl/_rels/workbook.xml.rels': strToU8(
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets
          .map(
            (_, i) =>
              `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
          )
          .join('') +
        `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        '</Relationships>',
    ),
    'xl/styles.xml': strToU8(styles(options.currencySymbol)),
  };
  sheets.forEach((sheet, i) => {
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(worksheet(sheet));
  });
  return zipSync(files, { level: 6 });
}

export const XLSX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
