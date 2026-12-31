import { CsvError, parseCsv } from './csv.js';

function lineOf(text: string): number {
  try {
    parseCsv(text);
  } catch (error) {
    expect(error).toBeInstanceOf(CsvError);
    return (error as CsvError).line;
  }
  throw new Error('hata bekleniyordu');
}

describe('parseCsv', () => {
  it('tırnak, kaçış, satır sonu türleri, BOM ve boş satırlar', () => {
    const text = '﻿value,label\r\n"a,b","say ""hi"""\n\n"multi\nline",x\rlast,';
    expect(parseCsv(text)).toEqual([
      ['value', 'label'],
      ['a,b', 'say "hi"'],
      ['multi\nline', 'x'],
      ['last', ''],
    ]);
  });

  it('son satırda satır sonu olmasa da okunur; boş metin boş liste', () => {
    expect(parseCsv('a,b\nc,d')).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
    expect(parseCsv('')).toEqual([]);
    expect(parseCsv('a\n')).toEqual([['a']]);
  });

  it('ayraç verilebilir: Excel Türkçe ve Bulgarca kurulumda noktalı virgül yazar', () => {
    expect(parseCsv('kod;fiyat\nA;"1.250,50"\nB;"x;y"', ';')).toEqual([
      ['kod', 'fiyat'],
      ['A', '1.250,50'],
      ['B', 'x;y'],
    ]);
  });

  it('bozuk tırnakta satır numarası bildirilir', () => {
    expect(lineOf('a,b\nx"y,z')).toBe(2);
    expect(lineOf('a\n"x"y,z')).toBe(2);
    expect(lineOf('a\n\n"open\nstill')).toBe(4);
  });
});
