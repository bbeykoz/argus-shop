import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { buildXlsx, columnName, escapeXml, excelDay, sheetNames } from './xlsx.js';

describe('xlsx yazıcı', () => {
  it('sütun adları, kaçış, sayfa adları ve Excel günü', () => {
    expect([0, 25, 26, 27, 701, 702].map(columnName)).toEqual(['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
    expect(escapeXml('a<b>&"c"\u0001')).toBe('a&lt;b&gt;&amp;&quot;c&quot;');
    expect(sheetNames(['Özet', 'özet', 'a/b:c', '', 'x'.repeat(40)])).toEqual([
      'Özet',
      'özet 2',
      'a b c',
      'Sheet4',
      'x'.repeat(31),
    ]);
    expect(excelDay('1900-03-01')).toBe(61);
    expect(excelDay('2026-12-11')).toBe(46367);
    expect(excelDay('11.12.2026')).toBeNull();
  });

  it('çalışma kitabı: başlık, tür biçimleri, formül yok, para ana birimde', () => {
    const file = buildXlsx(
      [
        {
          name: 'Siparişler',
          columns: [
            { header: 'Gün', type: 'date' },
            { header: 'Metin', type: 'text' },
            { header: 'Tutar', type: 'money', width: 14 },
            { header: 'Adet', type: 'integer' },
            { header: 'Oran', type: 'percent', fill: true },
          ],
          rows: [
            ['2026-12-11', '=HYPERLINK("x")', 123_456, 3.7, 0.05],
            [null, null, null, null, Number.NaN],
          ],
        },
        { name: 'Boş', columns: [{ header: 'A', type: 'text' }], rows: [] },
      ],
      { currencySymbol: '₺' },
    );
    const files = unzipSync(file);
    expect(Object.keys(files).sort()).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/_rels/workbook.xml.rels',
      'xl/styles.xml',
      'xl/workbook.xml',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ]);
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']!);
    expect(sheet).toContain('<c r="A2" s="3"><v>46367</v></c>');
    expect(sheet).toContain('=HYPERLINK(&quot;x&quot;)');
    expect(sheet).not.toContain('<f>');
    expect(sheet).toContain('<c r="C2" s="2"><v>1234.56</v></c>');
    expect(sheet).toContain('<c r="D2" s="4"><v>3</v></c>');
    expect(sheet).toContain('<c r="E2" s="5"><v>0.05</v></c>');
    // Doldurulacak sütunun başlığı renklidir.
    expect(sheet).toContain('<c r="E1" t="inlineStr" s="6">');
    expect(sheet).toContain('<row r="3"></row>');
    expect(sheet).toContain('<autoFilter ref="A1:E3"/>');
    expect(strFromU8(files['xl/styles.xml']!)).toContain('&quot;₺&quot;');
    expect(strFromU8(files['xl/workbook.xml']!)).toContain(
      '<definedName name="_xlnm._FilterDatabase" localSheetId="1" hidden="1">\'Boş\'!$A$1:$A$1</definedName>',
    );
    expect(() => buildXlsx([], { currencySymbol: '€' })).toThrow(RangeError);
  });

  it('açılır liste başka sayfanın sütunundan beslenir', () => {
    const file = buildXlsx(
      [
        {
          name: 'Ürünler',
          columns: [
            { header: 'Kod', type: 'text' },
            { header: 'Renk', type: 'text', choices: { sheet: "Değer'ler", column: 1, count: 3 } },
          ],
          rows: [],
        },
        { name: "Değer'ler", columns: [{ header: 'Renk', type: 'text' }], rows: [['Siyah']] },
      ],
      { currencySymbol: '₺' },
    );
    const files = unzipSync(file);
    const sheet = strFromU8(files['xl/worksheets/sheet1.xml']!);
    expect(sheet).toContain('<dataValidations count="1">');
    expect(sheet).toContain(`sqref="B2:B1001"><formula1>'Değer''ler'!$B$2:$B$4</formula1>`);
    expect(strFromU8(files['xl/worksheets/sheet2.xml']!)).not.toContain('dataValidations');
  });
});
