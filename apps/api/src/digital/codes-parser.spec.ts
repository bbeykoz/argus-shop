import { describe, expect, it } from 'vitest';
import { codeHint, parseCodes } from './codes-parser.js';

describe('parseCodes', () => {
  it('satır başına kod; boş satır ve yorum atlanır; tekrar ve geçersiz sayılır', () => {
    const result = parseCodes(
      [
        '# Valorant 1000 VP',
        'AAAA-BBBB-CCCC',
        '',
        'dddd-eeee',
        'AAAA-BBBB-CCCC',
        'x1',
        '  zzzz  ',
      ].join('\n'),
    );
    expect(result).toEqual({
      codes: ['AAAA-BBBB-CCCC', 'dddd-eeee', 'zzzz'],
      lines: 5,
      invalid: 1,
      repeated: 1,
    });
  });

  it('CSV: başlık, ilk sütun, tırnaklı alan, BOM ve CRLF', () => {
    const csv = '\uFEFFkod;tutar\r\nKOD-1111;100\r\n"KOD,2222";100\r\n"KOD ""3333""",x\r\n';
    expect(parseCodes(csv).codes).toEqual(['KOD-1111', 'KOD,2222', 'KOD "3333"']);
    expect(parseCodes('код\nАБВГ-1234').codes).toEqual(['АБВГ-1234']);
  });

  it('kontrol karakteri ve 100 karakterden uzun kod geçersiz', () => {
    expect(parseCodes('ab\u0007cd\nKISA\n' + 'x'.repeat(101)).invalid).toBe(2);
  });

  it('ipucu son 4 karakter', () => {
    expect(codeHint('AAAA-BBBB-1234')).toBe('1234');
  });
});
