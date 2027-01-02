import { describe, expect, it } from 'vitest';
import {
  chosenVariant,
  initialSelection,
  missingAxis,
  optionExtra,
  optionInStock,
  selectionPrice,
  swatch,
  variantGrid,
  variantParam,
  variantPayload,
  variantText,
  type ListingVariants,
} from './variants';

const option = (value: string) => ({ value, label: value.toUpperCase() });
const lira = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });
const view: ListingVariants = {
  axes: [
    { key: 'size', name: 'Beden', options: [option('s'), option('m')] },
    { key: 'color', name: 'Renk', options: [option('black'), option('white')] },
  ],
  items: [
    { id: 'sb', size: 's', color: 'black', price: lira(100), max: 3, left: 3 },
    { id: 'mb', size: 'm', color: 'black', price: lira(150), max: 0, left: 0 },
    { id: 'sw', size: 's', color: 'white', price: lira(120), max: 0, left: 0 },
  ],
  photos: {},
};

describe('ürün seçenekleri', () => {
  it('tek değerli eksen baştan seçili, beden alıcıya kalır', () => {
    const black = {
      ...view,
      axes: [view.axes[0]!, { ...view.axes[1]!, options: [option('black')] }],
    };
    expect(initialSelection(black)).toEqual({ color: 'black' });
    expect(initialSelection(view)).toEqual({});
    expect(missingAxis(black, { color: 'black' })?.key).toBe('size');
    expect(missingAxis(view, { size: 's', color: 'black' })).toBeNull();
  });

  it('bütün eksenler seçilince seçenek; satılmayan birleşimde yok', () => {
    expect(chosenVariant(view, { size: 's' })).toBeNull();
    expect(chosenVariant(view, { size: 's', color: 'black' })?.id).toBe('sb');
    expect(chosenVariant(view, { size: 'm', color: 'white' })).toBeNull();
  });

  it('stok diğer eksendeki seçime göre', () => {
    expect(optionInStock(view, {}, 'size', 's')).toBe(true);
    expect(optionInStock(view, {}, 'size', 'm')).toBe(false);
    expect(optionInStock(view, { size: 's' }, 'color', 'white')).toBe(false);
    expect(optionInStock(view, { size: 'm' }, 'size', 's')).toBe(true);
  });

  it('adresteki seçenek yalnızca stoktaysa geçer; adı okunur', () => {
    expect(variantParam(view, 'sb')?.id).toBe('sb');
    expect(variantParam(view, 'mb')).toBeNull();
    expect(variantParam(view, undefined)).toBeNull();
    expect(variantText(view, view.items[0]!)).toBe('S, BLACK');
    expect(variantText(view, { ...view.items[0]!, color: '' })).toBe('S');
  });

  it('fiyat seçime göre: kalanların en ucuzu, farklıysa "ve üzeri"; stoktaki öne geçer', () => {
    const stocked = {
      ...view,
      items: view.items.map((item) => ({ ...item, max: 1 })),
    };
    expect(selectionPrice(stocked, {})).toEqual({ price: lira(100), from: true });
    expect(selectionPrice(stocked, { size: 's' })).toEqual({ price: lira(100), from: true });
    expect(selectionPrice(stocked, { size: 'm' })).toEqual({ price: lira(150), from: false });
    // Yalnızca S siyah stokta.
    expect(selectionPrice(view, {})).toEqual({ price: lira(100), from: false });
    expect(selectionPrice(view, { color: 'white' })).toEqual({ price: lira(120), from: false });
    expect(optionExtra(view, {}, 'size', 'm')).toEqual(lira(50));
    expect(optionExtra(view, {}, 'size', 's')).toBeNull();
    expect(optionExtra(view, { size: 's' }, 'color', 'white')).toEqual(lira(20));
  });

  it('bilinen rengin dolgusu var', () => {
    expect(swatch('white')).toBe('#ffffff');
    expect(swatch('petrol')).toBeNull();
  });
});

describe('satıcının düzenleyicisi', () => {
  it('seçilen değerlerin tablosu, kategorideki sırayla', () => {
    expect(
      variantGrid(view.axes, { size: new Set(['m', 's']), color: new Set(['black']) }),
    ).toEqual([
      { size: 's', color: 'black' },
      { size: 'm', color: 'black' },
    ]);
    expect(variantGrid(view.axes, { color: new Set(['white']) })).toEqual([
      { size: '', color: 'white' },
    ]);
    expect(variantGrid(view.axes, {})).toEqual([]);
  });

  it('boş adet gönderilmez; bozuk adet ve fark, farksız seçeneği kalmayan liste reddedilir', () => {
    const row = (size: string, stock: string, extra = '') => ({ size, color: '', stock, extra });
    const payload = (...rows: ReturnType<typeof row>[]) =>
      variantPayload(rows, 10, (text) => (/^\d+$/.test(text) ? Number(text) * 100 : null));
    expect(payload(row('s', '4'), row('m', ' '))).toEqual([{ size: 's', stock: 4, extraMinor: 0 }]);
    expect(payload(row('s', '0'), row('m', '1', '5'))).toEqual([
      { size: 's', stock: 0, extraMinor: 0 },
      { size: 'm', stock: 1, extraMinor: 500 },
    ]);
    expect(payload()).toEqual([]);
    expect(payload(row('s', ''))).toBe('stockMissing');
    expect(payload(row('s', '11'))).toBe('stockInvalid');
    expect(payload(row('s', '1.5'))).toBe('stockInvalid');
    expect(payload(row('s', '1'), row('m', '1', 'beş'))).toBe('extraInvalid');
    expect(payload(row('s', '1', '5'))).toBe('extraAll');
  });
});
