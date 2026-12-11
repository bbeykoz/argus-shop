import { describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '../auth/auth.types.js';
import {
  AdminPromotionsController,
  ListingPromotionsController,
  promotionPurchaseSchema,
} from './promotions.controller.js';

const user = { userId: 'u', market: 'TR' } as AuthUser;
const meta = { ip: '203.0.113.5', userAgent: 'vitest' };

function service() {
  return {
    options: vi.fn(async (..._args: unknown[]) => ({})),
    purchase: vi.fn(async (..._args: unknown[]) => ({})),
    list: vi.fn(async (..._args: unknown[]) => ({ items: [], hasMore: false })),
  };
}

describe('doping uçları', () => {
  it('satıcı: seçenekler ve satın alma (dil ve IP bağlamdan)', async () => {
    const promotions = service();
    const c = new ListingPromotionsController(promotions as never);
    await c.options(user, 'l1');
    expect(promotions.options).toHaveBeenCalledWith(user, 'l1');
    const body = { items: [{ kind: 'TOP' as const, days: 7 }], method: 'CARD' as const };
    await c.purchase(user, { market: 'TR', locale: 'bg' } as never, meta, 'l1', 'key-0001', body);
    expect(promotions.purchase).toHaveBeenCalledWith(user, 'l1', 'key-0001', body, {
      locale: 'bg',
      ip: meta.ip,
    });
  });

  it('gövde: en az bir ürün, bilinen ürün ve yöntem', () => {
    expect(promotionPurchaseSchema.safeParse({ items: [], method: 'CARD' }).success).toBe(false);
    expect(
      promotionPurchaseSchema.safeParse({ items: [{ kind: 'GOLD', days: 7 }], method: 'CARD' })
        .success,
    ).toBe(false);
    expect(
      promotionPurchaseSchema.safeParse({ items: [{ kind: 'TOP', days: 7 }], method: 'CASH' })
        .success,
    ).toBe(false);
    expect(
      promotionPurchaseSchema.safeParse({ items: [{ kind: 'TOP', days: 7 }], method: 'WALLET' })
        .success,
    ).toBe(true);
  });

  it('personel: durum, dönem ve sayfa süzgeci', async () => {
    const promotions = service();
    const c = new AdminPromotionsController(promotions as never);
    await c.list('tr', 'FAILED', '2027-01', '2');
    await c.list('bg', 'NOPE', '2027-1', 'x');
    expect(promotions.list.mock.calls).toEqual([
      ['TR', { status: 'FAILED', period: '2027-01', page: 2 }],
      ['BG', { page: 0 }],
    ]);
  });
});
