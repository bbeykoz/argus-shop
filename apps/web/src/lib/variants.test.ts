import { describe, expect, it } from 'vitest';
import {
  chosenVariant,
  initialSelection,
  missingAxis,
  optionInStock,
  swatch,
  variantGrid,
  variantParam,
  variantPayload,
  variantText,
  type ListingVariants,
} from './variants';

const option = (value: string) => ({ value, label: value.toUpperCase() });
const view: ListingVariants = {
  axes: [
    { key: 'size', name: 'Beden', options: [option('s'), option('m')] },
    { key: 'color', name: 'Renk', options: [option('black'), option('white')] },
  ],
  items: [
    { id: 'sb', size: 's', color: 'black', max: 3, left: 3 },
    { id: 'mb', size: 'm', color: 'black', max: 0, left: 0 },
    { id: 'sw', size: 's', color: 'white', max: 0, left: 0 },
  ],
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

  it('boş adet gönderilmez, bozuk adet reddedilir', () => {
    const row = (size: string, stock: string) => ({ size, color: '', stock });
    expect(variantPayload([row('s', '4'), row('m', ' ')], 10)).toEqual([{ size: 's', stock: 4 }]);
    expect(variantPayload([row('s', '0')], 10)).toEqual([{ size: 's', stock: 0 }]);
    expect(variantPayload([row('s', '11')], 10)).toBeNull();
    expect(variantPayload([row('s', '1.5')], 10)).toBeNull();
  });
});
