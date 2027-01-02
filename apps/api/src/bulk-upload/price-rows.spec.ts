import {
  planChanges,
  PRICE_COLUMNS,
  readPriceRows,
  type PriceColumn,
  type SheetListing,
} from './price-rows.js';
import type { Cell } from './table-reader.js';

const names = Object.fromEntries(
  PRICE_COLUMNS.map((column) => [column, [column]]),
) as unknown as Record<PriceColumn, string[]>;
const HEADER = ['number', 'code', 'size', 'color', 'newPrice', 'currentStock', 'newStock'];
const read = (...rows: Cell[][]) =>
  readPriceRows(
    [HEADER, ...rows].map((cells, i) => ({ line: i + 1, cells })),
    names,
    'tr',
  );
const listing = (overrides: Partial<SheetListing> = {}): SheetListing => ({
  id: 'a',
  number: 10_000_001,
  code: 'TS-1',
  title: 'Pamuklu tişört',
  status: 'ACTIVE',
  priceMinor: 10_000,
  stock: 5,
  maxStock: 100,
  expired: false,
  variants: [],
  ...overrides,
});
const sized = listing({
  stock: 5,
  variants: [
    { id: 's', stock: 2, extraMinor: 0, size: ['S', 's'], color: ['Siyah', 'black', 'Черен'] },
    { id: 'm', stock: 3, extraMinor: 2_000, size: ['M', 'm'], color: ['Siyah', 'black', 'Черен'] },
  ],
});
const plan = (rows: Cell[][], ...listings: SheetListing[]) =>
  planChanges(read(...rows).rows, listings, {
    currency: 'TRY',
    locale: 'tr',
    maxPriceMinor: 1_000_000,
    warnPercent: 50,
  });
const codes = (changes: ReturnType<typeof plan>) =>
  changes.flatMap((change) => change.issues.map((issue) => `${issue.column}:${issue.code}`));

describe('readPriceRows', () => {
  it('yeni değeri olmayan satır değişiklik değildir; anahtar ve eski adet sütunu zorunludur', () => {
    const sheet = read([1, 'A', '', '', '', 5, ''], [2, ' ts-2 ', '', '', 90, '', '']);
    expect(sheet.untouched).toBe(1);
    expect(sheet.rows).toMatchObject([{ line: 3, number: 2, code: 'TS-2', newPrice: 90 }]);

    const head = (...cells: string[]) => readPriceRows([{ line: 1, cells }], names, 'tr').missing;
    expect(head('title', 'newPrice')).toEqual(['number']);
    expect(head('code', 'title')).toEqual(['newPrice', 'newStock']);
    expect(head('code', 'newStock')).toEqual(['currentStock']);
    expect(head('code', 'newPrice')).toEqual([]);
    expect(readPriceRows([], names, 'tr').missing).toContain('number');
  });

  it('veritabanına sığmayan ilan numarası aranmaz', () => {
    expect(read([99_999_999_999, '', '', '', 90, '', '']).rows[0]!.number).toBeNull();
  });
});

describe('planChanges', () => {
  it('fiyat ve stok birlikte değişir; numara yoksa ürün koduyla bulunur', () => {
    expect(plan([['', 'ts-1', '', '', '89,90', 5, 8]], listing())).toMatchObject([
      {
        listing: { id: 'a' },
        prices: [{ variantId: null, label: '', from: 10_000, to: 8_990 }],
        pricing: { priceMinor: 8_990 },
        stocks: [{ variantId: null, from: 5, to: 8 }],
        large: false,
        issues: [],
      },
    ]);
  });

  it('yazılan değer zaten geçerliyse değişiklik yoktur: dosya ikinci kez yüklenebilir', () => {
    // Dosyadaki eski adet 9 idi; ilk yüklemede 5 oldu.
    expect(plan([[10_000_001, '', '', '', 100, 9, 5]], listing())).toEqual([]);
  });

  it('dosya indikten sonra satış olduysa adet yazılmaz ve güncel sayı söylenir', () => {
    const [change] = plan([[10_000_001, '', '', '', '', 7, 20]], listing());
    expect(change!.stocks).toEqual([]);
    expect(change!.issues).toEqual([{ line: 2, column: 'newStock', code: 'stale', now: 5 }]);
    expect(codes(plan([[10_000_001, '', '', '', '', '', 20]], listing()))).toEqual([
      'currentStock:required',
    ]);
    // Hiç stok girilmemiş üründe eski adet boştur.
    expect(
      plan([[10_000_001, '', '', '', '', '', 20]], listing({ stock: null }))[0]!.stocks,
    ).toEqual([{ variantId: null, label: '', from: null, to: 20 }]);
  });

  it('beden ve renk üç dilde tanınır; her seçenek kendi adediyle değişir', () => {
    const rows: Cell[][] = [
      [10_000_001, '', 's', 'черен', 110, 2, 0],
      [10_000_001, '', 'M', 'Siyah', '', 3, 9],
    ];
    expect(plan(rows, sized)).toMatchObject([
      {
        prices: [{ variantId: 's', label: 'S, Siyah', from: 10_000, to: 11_000 }],
        stocks: [
          { variantId: 's', label: 'S, Siyah', from: 2, to: 0 },
          { variantId: 'm', label: 'M, Siyah', from: 3, to: 9 },
        ],
        issues: [],
      },
    ]);
    expect(codes(plan([[10_000_001, '', 'XL', 'Siyah', '', 0, 4]], sized))).toEqual([
      'size:noOption',
    ]);
    expect(codes(plan([rows[1]!, rows[1]!], sized))).toEqual(['newStock:duplicate']);
    expect(codes(plan([[10_000_001, '', 'M', 'Siyah', '', 3, 99]], sized))).toEqual([
      'newStock:tooBig',
    ]);
  });

  it('bedenin fiyatı kendi satırındadır; ilanın fiyatı en ucuz bedeninki olur', () => {
    const pricing = (...rows: Cell[][]) => {
      const [change] = plan(rows, sized);
      return change?.pricing && [change.pricing.priceMinor, ...change.pricing.extras.values()];
    };
    const row = (size: string, price: Cell): Cell[] => [
      10_000_001,
      '',
      size,
      'Siyah',
      price,
      '',
      '',
    ];
    // S 100, M 120: yalnızca M'nin fiyatı değişir.
    expect(pricing(row('M', 150))).toEqual([10_000, 0, 5_000]);
    // M en ucuz olunca ilanın fiyatı iner, S'nin kendi fiyatı aynı kalır.
    expect(pricing(row('M', 80))).toEqual([8_000, 2_000, 0]);
    expect(pricing(row('S', 130), row('M', 130))).toEqual([13_000, 0, 0]);
    // Bedeni ve rengi boş satır bütün bedenler içindir.
    expect(pricing([10_000_001, '', '', '', 90, '', ''])).toEqual([9_000, 0, 0]);
    expect(pricing(row('M', 120))).toBeUndefined();
    expect(codes(plan([row('XL', 90)], sized))).toEqual(['size:noOption']);
    expect(codes(plan([row('M', 90), row('M', 95)], sized))).toEqual(['newPrice:conflict']);
    expect(codes(plan([row('M', 90)], { ...sized, priceMinor: null }))).toEqual([
      'newPrice:required',
    ]);
  });

  it('büyük fiyat farkı işaretlenir: eksik sıfır gözden kaçmaz', () => {
    const large = (price: Cell) =>
      plan([[10_000_001, '', '', '', price, '', '']], listing())[0]!.large;
    expect(large(10)).toBe(true);
    expect(large(150)).toBe(true);
    expect(large(149)).toBe(false);
  });

  it('anlaşılmayan, çelişen ve kapalı satırlar nedeniyle gelir', () => {
    const price = (value: Cell, ...listings: SheetListing[]) =>
      codes(plan([[10_000_001, '', '', '', value, '', '']], ...listings));
    expect(price('bin lira', listing())).toEqual(['newPrice:invalid']);
    expect(price(0, listing())).toEqual(['newPrice:invalid']);
    expect(price(99_999, listing())).toEqual(['newPrice:tooBig']);
    expect(price(90)).toEqual(['number:notFound']);
    expect(price(90, listing({ status: 'EXPIRED' }))).toEqual(['newPrice:closed']);
    expect(
      codes(
        plan(
          [
            [10_000_001, '', '', '', 90, '', ''],
            [10_000_001, '', '', '', 95, '', ''],
          ],
          listing(),
        ),
      ),
    ).toEqual(['newPrice:conflict']);
    const stock = (value: Cell, item: SheetListing) =>
      codes(plan([[10_000_001, '', '', '', '', item.stock ?? '', value]], item));
    expect(stock('çok', listing())).toEqual(['newStock:invalid']);
    expect(stock(101, listing())).toEqual(['newStock:tooBig']);
    expect(stock(3, listing({ maxStock: null }))).toEqual(['newStock:noStock']);
    expect(stock(3, listing({ status: 'EXPIRED' }))).toEqual(['newStock:closed']);
  });

  it('satılmış ürünün fiyatı yalnızca stokla yeniden açılırken değişir', () => {
    const sold = listing({ status: 'SOLD', stock: 0 });
    expect(codes(plan([[10_000_001, '', '', '', 90, '', '']], sold))).toEqual(['newPrice:closed']);
    expect(plan([[10_000_001, '', '', '', 90, 0, 4]], sold)).toMatchObject([
      { prices: [{ to: 9_000 }], stocks: [{ to: 4 }], issues: [] },
    ]);
    expect(codes(plan([[10_000_001, '', '', '', 90, 0, 4]], { ...sold, expired: true }))).toEqual([
      'newPrice:closed',
    ]);
  });
});
