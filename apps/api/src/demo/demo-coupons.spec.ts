import { getMarketConfig, normalizeCouponCode, PLATFORM_CODE_PREFIX } from '@argus/config';
import type { Database } from '../infra/database-router.js';
import { DEMO_SELLERS } from './demo-content.js';
import { DEMO_COUPONS, writeDemoCoupons } from './demo-coupons.js';

const NOW = new Date('2027-03-26T09:00:00.000Z');

describe('örnek kuponlar', () => {
  it('kodlar panelin ve mağaza formunun kurallarına uyar', () => {
    const stores = new Set(DEMO_SELLERS.filter((s) => s.store).map((s) => s.handle));
    for (const coupon of DEMO_COUPONS) {
      expect(normalizeCouponCode(coupon.code)).toBe(coupon.code);
      expect(coupon.code.startsWith(PLATFORM_CODE_PREFIX)).toBe(!coupon.store);
      if (coupon.store) expect(stores).toContain(coupon.store);
      for (const market of ['TR', 'BG'] as const) {
        const share = getMarketConfig(market).coupons.maxStoreShareBps;
        // Yazan tutar her sepette tam uygulanır.
        if (coupon.amount) {
          expect(coupon.amount[market] * 10_000).toBeLessThanOrEqual(
            coupon.minBasket[market] * share,
          );
        } else {
          expect(coupon.percent! * 100).toBeLessThanOrEqual(share);
        }
      }
    }
  });

  it('mağazası olan kuponları yazar, süresi yaklaşanı uzatır', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 2 });
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const db = { coupon: { createMany, updateMany } } as unknown as Pick<Database, 'coupon'>;
    await expect(writeDemoCoupons(db, 'BG', [{ id: 'u1', handle: 'yuva' }], NOW)).resolves.toBe(2);
    const endsAt = new Date('2027-06-24T09:00:00.000Z');
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        code: { in: ['ARGUS50', 'YUVA20'] },
        disabledAt: null,
        endsAt: { lt: new Date('2027-04-25T09:00:00.000Z') },
      },
      data: { endsAt },
    });
    expect(createMany).toHaveBeenCalledWith({
      data: [
        {
          code: 'ARGUS50',
          source: 'PLATFORM',
          storeUserId: null,
          kind: 'FIXED',
          percentBps: null,
          amountMinor: 200n,
          minBasketMinor: 4_000n,
          currency: 'EUR',
          startsAt: NOW,
          endsAt,
        },
        {
          code: 'YUVA20',
          source: 'STORE',
          storeUserId: 'u1',
          kind: 'PERCENT',
          percentBps: 2_000,
          amountMinor: null,
          minBasketMinor: 5_000n,
          currency: 'EUR',
          startsAt: NOW,
          endsAt,
        },
      ],
      skipDuplicates: true,
    });
  });
});
