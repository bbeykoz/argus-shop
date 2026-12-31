/** Hata satırı 1'den başlar. */
export class CsvError extends Error {
  constructor(readonly line: number) {
    super(`CSV satır ${line}`);
  }
}

/**
 * RFC 4180 CSV: tırnaklı alanlar, tırnak içinde virgül, satır sonu ve `""` kaçışı. Boş satırlar
 * atlanır. Biçim bozuksa hangi satırda olduğu bildirilir. Excel dilin ayırıcısını yazar
 * (`delimiter`): Türkçe ve Bulgarcada noktalı virgül.
 */
export function parseCsv(text: string, delimiter = ','): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let fieldStart = true;
  const source = text.replace(/^\uFEFF/, '');

  const endRow = () => {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
    row = [];
    field = '';
    fieldStart = true;
  };

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]!;
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
          const next = source[i + 1];
          if (next !== undefined && next !== delimiter && next !== '\n' && next !== '\r') {
            throw new CsvError(line);
          }
        }
      } else {
        if (char === '\n') line += 1;
        field += char;
      }
      continue;
    }
    if (char === '"') {
      if (!fieldStart) throw new CsvError(line);
      quoted = true;
      fieldStart = false;
    } else if (char === delimiter) {
      row.push(field);
      field = '';
      fieldStart = true;
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i += 1;
      endRow();
      line += 1;
    } else {
      field += char;
      fieldStart = false;
    }
  }
  if (quoted) throw new CsvError(line);
  if (field !== '' || row.length > 0) endRow();
  return rows;
}
