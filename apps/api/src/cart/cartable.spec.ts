import { cartFulfillment, type CartCandidate } from './cartable.js';

const shoe: CartCandidate = {
  status: 'ACTIVE',
  priceMinor: 100_00n,
  safePayment: true,
  delivery: ['SHIPPING', 'PICKUP'],
  attributes: {},
};

describe('cartFulfillment', () => {
  it('kargolu ürün kargoyla, anında teslimli kod dijital olarak sepete girer', () => {
    expect(cartFulfillment(shoe, 'FASHION', false)).toBe('SHIPPING');
    const epin: CartCandidate = {
      ...shoe,
      delivery: ['DIGITAL'],
      attributes: { deliveryType: 'instant' },
    };
    expect(cartFulfillment(epin, 'DIGITAL', false)).toBe('DIGITAL');
  });

  it.each([
    ['elden teslim', { delivery: ['PICKUP'] }],
    ['güvenli ödeme kapalı', { safePayment: false }],
    ['fiyatsız', { priceMinor: null }],
    ['yayında değil', { status: 'SOLD' }],
  ])('%s: sepete girmez', (_, patch) => {
    expect(cartFulfillment({ ...shoe, ...patch } as CartCandidate, 'FASHION', false)).toBeNull();
  });

  it('kapora kategorisi, elle teslim ve hesap satışı sepete girmez', () => {
    expect(cartFulfillment(shoe, 'VEHICLE', true)).toBeNull();
    const manual: CartCandidate = {
      ...shoe,
      delivery: ['DIGITAL'],
      attributes: { deliveryType: 'manual' },
    };
    expect(cartFulfillment(manual, 'DIGITAL', false)).toBeNull();
    expect(
      cartFulfillment({ ...manual, attributes: { deliveryType: 'account' } }, 'DIGITAL', false),
    ).toBeNull();
  });
});
