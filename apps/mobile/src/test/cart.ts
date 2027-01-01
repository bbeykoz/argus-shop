import type { CartLine, CartView, CheckoutGroupView } from '../lib/api/cart-types';
import type { OrderSummary } from '../lib/api/order-types';

/** Sepet testlerinin örnek verileri. */
export const TRY = (amountMinor: number) => ({ amountMinor, currency: 'TRY' as const });
export const listingUuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const GROUP = 'tr_00000000-0000-4000-8000-0000000000c1';

export function cartLine(n: number, overrides: Partial<CartLine> = {}): CartLine {
  return {
    ref: listingUuid(n),
    listingId: listingUuid(n),
    variant: null,
    slug: `urun-${n}`,
    title: `Ürün ${n}`,
    cover: `https://cdn.test/${n}`,
    quantity: 1,
    maxQuantity: 5,
    fulfillment: 'SHIPPING',
    price: TRY(100_00),
    addedPrice: TRY(100_00),
    amounts: {
      item: TRY(100_00),
      multiBuy: TRY(0),
      shipping: TRY(0),
      shippingPayer: 'SELLER',
      buyerServiceFee: TRY(0),
      buyerTotal: TRY(100_00),
      sellerCommission: TRY(5_00),
      sellerShipping: TRY(0),
      sellerNet: TRY(95_00),
    },
    reason: null,
    ...overrides,
  };
}

/** Her satır ayrı mağazada; toplam satır sayısı × 100 ₺. */
export function cartView(lines: readonly CartLine[], overrides: Partial<CartView> = {}): CartView {
  const total = TRY(lines.length * 100_00);
  return {
    count: lines.length,
    maxItems: 20,
    stores: lines.map((line, i) => ({
      slug: `magaza-${i + 1}`,
      name: `Mağaza ${i + 1}`,
      logoUrl: null,
      items: [line],
    })),
    unavailable: [],
    pending: [],
    totals: { items: total, multiBuy: TRY(0), shipping: TRY(0), serviceFee: TRY(0), total },
    needsAddress: true,
    pointDelivery: { enabled: false, carriers: [] },
    postalCode: { pattern: '^\\d{5}$', required: false },
    ...overrides,
  };
}

export function groupView(overrides: Partial<CheckoutGroupView> = {}): CheckoutGroupView {
  const order = (n: number) =>
    ({
      id: `tr_00000000-0000-4000-8000-0000000000d${n}`,
      status: 'PENDING_PAYMENT',
      listing: { id: listingUuid(n), title: `Ürün ${n}` },
      amounts: { buyerTotal: TRY(100_00) },
    }) as OrderSummary;
  return {
    id: GROUP,
    status: 'PENDING',
    declined: false,
    removed: 0,
    total: TRY(300_00),
    refund: null,
    deadline: '2026-12-26T10:00:00.000Z',
    orders: [order(1), order(2), order(3)],
    ...overrides,
  };
}
