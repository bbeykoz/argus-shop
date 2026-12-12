import { describe, expect, it } from 'vitest';
import {
  isPromotionMethod,
  selectionFromForm,
  selectionTotal,
  type PromotionProduct,
} from './promotions';

const money = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });
const products: PromotionProduct[] = [
  {
    kind: 'SHOWCASE',
    options: [
      { days: 7, price: money(24_900) },
      { days: 14, price: money(44_900) },
    ],
    activeUntil: null,
  },
  { kind: 'URGENT', options: [{ days: 7, price: money(7_900) }], activeUntil: null },
];

describe('öne çıkarma seçimi', () => {
  it('toplam seçilen sürelerin fiyatı; bilinmeyen süre sayılmaz', () => {
    expect(selectionTotal(products, {})).toBe(0);
    expect(selectionTotal(products, { SHOWCASE: 14, URGENT: 7 })).toBe(52_800);
    expect(selectionTotal(products, { SHOWCASE: 30 })).toBe(0);
  });

  it('formdan yalnızca işaretli ürünler ve geçerli gün', () => {
    const form = new FormData();
    form.set('p_SHOWCASE', 'on');
    form.set('d_SHOWCASE', '14');
    form.set('d_URGENT', '7');
    form.set('p_TOP', 'on');
    form.set('d_TOP', 'x');
    expect(selectionFromForm(form)).toEqual([{ kind: 'SHOWCASE', days: 14 }]);
    expect(isPromotionMethod('WALLET')).toBe(true);
    expect(isPromotionMethod('CREDIT')).toBe(true);
    expect(isPromotionMethod('CASH')).toBe(false);
  });
});
