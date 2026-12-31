import { FIXED_COLUMNS, priceOf, readProducts, type BulkContext } from './bulk-rows.js';
import type { Cell, TableRow } from './table-reader.js';

const context = (overrides: Partial<BulkContext> = {}): BulkContext => ({
  names: {
    code: ['Ürün kodu', 'Код на продукта'],
    title: ['Ürün adı', 'Име'],
    description: ['Açıklama', 'Описание'],
    price: ['Fiyat', 'Цена'],
    stock: ['Stok', 'Наличност'],
  },
  attributes: [
    {
      key: 'size',
      type: 'SELECT',
      required: true,
      names: ['Beden', 'Размер'],
      options: ['s', 'm', 'l'].map((value) => ({ value, labels: [value.toUpperCase()] })),
    },
    {
      key: 'color',
      type: 'SELECT',
      required: false,
      names: ['Renk', 'Цвят'],
      options: [
        { value: 'black', labels: ['Siyah', 'Черен', 'Black'] },
        { value: 'white', labels: ['Beyaz', 'Бял', 'White'] },
      ],
    },
    {
      key: 'season',
      type: 'MULTISELECT',
      required: false,
      names: ['Mevsim'],
      options: [
        { value: 'summer', labels: ['Yaz'] },
        { value: 'winter', labels: ['Kış'] },
      ],
    },
    { key: 'weight', type: 'NUMBER', required: false, names: ['Ağırlık'], options: [] },
    { key: 'boxed', type: 'BOOLEAN', required: false, names: ['Kutulu'], options: [] },
  ],
  currency: 'TRY',
  locale: 'tr',
  maxPriceMinor: 10_000_000,
  maxStock: 1_000,
  maxVariants: 3,
  ...overrides,
});
const HEADER = ['Ürün Kodu *', 'ürün adı', 'AÇIKLAMA', 'Fiyat', 'Stok', 'Beden', 'Renk'];
const table = (...rows: Cell[][]): TableRow[] => rows.map((cells, i) => ({ line: i + 1, cells }));
const TITLE = 'Pamuklu bisiklet yaka tişört';
const TEXT = 'Yüzde yüz pamuk, günlük kullanım.';

describe('priceOf', () => {
  it('Excel sayısı ve dilin yazımı; kuruştan küçük kesir anlaşılmaz', () => {
    expect(priceOf(1250.5, 'TRY', 'tr')).toBe(125_050);
    expect(priceOf('1.250,50 TL', 'TRY', 'tr')).toBe(125_050);
    expect(priceOf(19.99, 'EUR', 'bg')).toBe(1_999);
    expect(priceOf(1.005, 'TRY', 'tr')).toBeNull();
    expect(priceOf('bin lira', 'TRY', 'tr')).toBeNull();
  });
});

describe('readProducts', () => {
  it('başlık dil, büyük harf ve yıldız ayırmaz; değerler etiketiyle okunur', () => {
    const { products, ignored, missing } = readProducts(
      table(
        [...HEADER, 'Mevsim', 'Ağırlık', 'Kutulu', 'Raf no'],
        ['T-1', ` ${TITLE} `, TEXT, 199.9, 12, 'm', 'черен', 'Yaz, kış', '1,5', 'Evet', 'B3'],
      ),
      context(),
    );
    expect(missing).toEqual([]);
    expect(ignored).toEqual(['Raf no']);
    expect(products).toEqual([
      {
        code: 'T-1',
        line: 2,
        title: TITLE,
        description: TEXT,
        priceMinor: 19_990,
        stock: 12,
        attributes: {
          size: 'm',
          color: 'black',
          season: ['summer', 'winter'],
          weight: 1.5,
          boxed: true,
        },
        variants: [],
        issues: [],
      },
    ]);
  });

  it('aynı kodun satırları tek ürünün bedenleridir; ad ve fiyat ilk satırdan', () => {
    const { products } = readProducts(
      table(
        HEADER,
        ['T-1', TITLE, TEXT, '199', 3, 'S', 'Siyah'],
        ['T-2', TITLE, TEXT, '99', 1, 'S', ''],
        ['t-1', '', '', '', 4, 'M', 'Siyah'],
      ),
      context(),
    );
    expect(products).toHaveLength(2);
    expect(products[0]).toMatchObject({
      code: 'T-1',
      stock: 7,
      variants: [
        { size: 's', color: 'black', stock: 3 },
        { size: 'm', color: 'black', stock: 4 },
      ],
      issues: [],
    });
    expect(products[1]).toMatchObject({ code: 'T-2', stock: 1, variants: [] });
  });

  it('hatalar satırı ve sütunuyla', () => {
    const { products } = readProducts(
      table(
        HEADER,
        ['', 'Kısa', '', 'bedava', '-1', 'XXS', ''],
        ['K-1', TITLE, TEXT, 200_000, 5_000, 'S', ''],
        ['D-1', TITLE, TEXT, 10, 1, 'S', 'Siyah'],
        ['D-1', '', '', '', '', 'S', 'Siyah'],
        ['D-1', '', '', '', 1, '', 'mor'],
        ['E-1', TITLE, TEXT, 10, 1, '', ''],
        ['E-1', TITLE, TEXT, 10, 1, '', ''],
      ),
      context(),
    );
    const issues = products.map((p) => p.issues.map((i) => `${i.line} ${i.column} ${i.code}`));
    expect(issues[0]).toEqual([
      '2 code required',
      '2 title tooShort',
      '2 description required',
      '2 price invalid',
      '2 attributes.size invalid',
      '2 stock invalid',
    ]);
    expect(issues[1]).toEqual(['3 price tooBig', '3 stock tooBig']);
    expect(issues[2]).toEqual([
      '5 code duplicate',
      '5 stock required',
      '6 attributes.size required',
      '6 attributes.color invalid',
    ]);
    expect(issues[3]).toEqual(['8 code duplicate']);
  });

  it('zorunlu sütun yoksa ürün okunmaz, eksikler söylenir; boş dosya', () => {
    expect(readProducts(table(['Kod', 'Fiyat'], ['A', 1]), context())).toEqual({
      products: [],
      ignored: ['Kod'],
      missing: ['code', 'title', 'description', 'stock', 'attributes.size'],
    });
    expect(readProducts([], context()).missing).toEqual([...FIXED_COLUMNS]);
  });

  it('seçenek sınırı aşılırsa ürün işaretlenir', () => {
    const { products } = readProducts(
      table(
        HEADER,
        ['T', TITLE, TEXT, 10, 1, 'S', 'Siyah'],
        ['T', '', '', '', 1, 'M', 'Siyah'],
        ['T', '', '', '', 1, 'L', 'Siyah'],
        ['T', '', '', '', 1, 'S', 'Beyaz'],
      ),
      context(),
    );
    expect(products[0]!.issues).toEqual([{ line: 2, column: 'code', code: 'tooBig' }]);
  });
});
