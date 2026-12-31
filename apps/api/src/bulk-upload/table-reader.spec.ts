import { strToU8, zipSync } from 'fflate';
import { buildXlsx } from '../finance-reports/xlsx.js';
import { csvDelimiter, readTable, UnreadableTable } from './table-reader.js';

const utf8 = (text: string) => new TextEncoder().encode(text);

describe('readTable: CSV', () => {
  it('ayırıcıyı başlıktan bulur; tırnaklı metin ve boş satır', () => {
    expect(csvDelimiter('a;b;c\n1,2;3;4')).toBe(';');
    expect(csvDelimiter('a\tb\n')).toBe('\t');
    expect(csvDelimiter('"a;b;c",d')).toBe(',');
    expect(readTable(utf8('\uFEFFKod;Ad\n A1 ;"Tişört; mavi"\n;\n'), 'tr')).toEqual([
      { line: 1, cells: ['Kod', 'Ad'] },
      { line: 2, cells: ['A1', 'Tişört; mavi'] },
    ]);
  });

  it('UTF-8 olmayan dosya dilin kod sayfasıyla okunur', () => {
    // "Şapka" windows-1254, "Шапка" windows-1251.
    expect(readTable(Uint8Array.of(0xde, 0x61, 0x70, 0x6b, 0x61), 'tr')[0]!.cells).toEqual([
      'Şapka',
    ]);
    expect(readTable(Uint8Array.of(0xd8, 0xe0, 0xef, 0xea, 0xe0), 'bg')[0]!.cells).toEqual([
      'Шапка',
    ]);
  });

  it('tablo olmayan ve bozuk dosya okunmaz', () => {
    expect(() => readTable(Uint8Array.of(0xff, 0xd8, 0, 0x10), 'tr')).toThrow(UnreadableTable);
    expect(() => readTable(utf8('a,"b'), 'tr')).toThrow(UnreadableTable);
    expect(() => readTable(utf8('PK bozuk zip'), 'tr')).toThrow(UnreadableTable);
  });
});

describe('readTable: Excel', () => {
  /** Excel'in kendi yazdığı biçim: ortak metinler, boşluklu hücreler, ad alanı öneki. */
  const workbook = (sheet: string, shared = '', target = 'worksheets/sheet7.xml') =>
    zipSync({
      'xl/workbook.xml': strToU8(
        '<workbook><sheets><sheet name="A" sheetId="1" r:id="rId3"/><sheet name="B" r:id="rId1"/></sheets></workbook>',
      ),
      'xl/_rels/workbook.xml.rels': strToU8(
        `<Relationships><Relationship Id="rId1" Target="worksheets/other.xml"/><Relationship Id="rId3" Target="${target}"/></Relationships>`,
      ),
      'xl/sharedStrings.xml': strToU8(shared),
      'xl/worksheets/sheet7.xml': strToU8(sheet),
      'xl/worksheets/other.xml': strToU8('<worksheet/>'),
      'xl/media/huge.bin': new Uint8Array(10),
    });

  it('kendi şablonumuzu okur: metin, sayı, boş hücre', () => {
    const file = buildXlsx(
      [
        {
          name: 'Ürünler',
          columns: [
            { header: 'Kod *', type: 'text' },
            { header: 'Ad', type: 'text' },
            { header: 'Stok', type: 'integer' },
          ],
          rows: [
            ['A & "B" <1>', null, 5],
            [null, null, null],
          ],
        },
      ],
      { currencySymbol: '₺' },
    );
    expect(readTable(file, 'tr')).toEqual([
      { line: 1, cells: ['Kod *', 'Ad', 'Stok'] },
      { line: 2, cells: ['A & "B" <1>', '', 5] },
    ]);
  });

  it('ilk sayfa, ortak metinler, atlanan hücreler, hata hücresi ve satır numarası', () => {
    const shared =
      '<x:sst><x:si><x:t>Kod</x:t></x:si><x:si/><x:si><x:r><x:t>Mavi </x:t></x:r><x:r><x:t>elbise&#10;yeni</x:t></x:r><x:rPh sb="0"><x:t>okunuş</x:t></x:rPh></x:si></x:sst>';
    const sheet =
      '<x:worksheet><x:cols><x:col min="1"/></x:cols><x:sheetData>' +
      '<x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c></x:row><x:row r="2"/>' +
      '<x:row r="4"><x:c r="A4" t="s"><x:v>2</x:v></x:c><x:c r="C4" s="3"><x:v>1250.5</x:v></x:c><x:c r="D4" t="e"><x:v>#N/A</x:v></x:c><x:c t="str"><x:f>1+1</x:f><x:v>iki</x:v></x:c></x:row>' +
      '</x:sheetData></x:worksheet>';
    expect(readTable(workbook(sheet, shared), 'tr')).toEqual([
      { line: 1, cells: ['Kod'] },
      { line: 4, cells: ['Mavi elbise\nyeni', '', 1250.5, '', 'iki'] },
    ]);
    expect(readTable(workbook(sheet, shared, '/xl/worksheets/sheet7.xml'), 'tr')).toHaveLength(2);
  });

  it('kapanmayan etiketlerle dolu dosya hemen biter', () => {
    const started = performance.now();
    expect(readTable(workbook('<row><c>'.repeat(400_000)), 'tr')).toEqual([]);
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it('sayfası olmayan veya açılınca çok büyüyen dosya okunmaz', () => {
    expect(() => readTable(zipSync({ 'a.txt': strToU8('x') }), 'tr')).toThrow(UnreadableTable);
    const bomb = zipSync({ 'xl/worksheets/sheet1.xml': new Uint8Array(25 * 1024 * 1024) });
    expect(() => readTable(bomb, 'tr')).toThrow(UnreadableTable);
  });
});
