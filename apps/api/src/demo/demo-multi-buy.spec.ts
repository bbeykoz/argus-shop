import { getMarketConfig, multiBuyShareBps } from '@argus/config';
import type { Database } from '../infra/database-router.js';
import { DEMO_SELLERS } from './demo-content.js';
import { DEMO_MULTI_BUYS, writeDemoMultiBuys } from './demo-multi-buy.js';

const NOW = new Date('2027-03-26T09:00:00.000Z');

describe('örnek çoklu alım kampanyaları', () => {
  it('mağazası olan satıcılarda ve iki marketin sınırlarında', () => {
    const stores = new Set(DEMO_SELLERS.filter((s) => s.store).map((s) => s.handle));
    for (const rule of DEMO_MULTI_BUYS) {
      expect(stores).toContain(rule.store);
      for (const market of ['TR', 'BG'] as const) {
        const { maxQuantity, maxShareBps } = getMarketConfig(market).multiBuy;
        expect(rule.minQuantity).toBeLessThanOrEqual(maxQuantity);
        expect(multiBuyShareBps(rule)).toBeLessThanOrEqual(maxShareBps);
      }
    }
  });

  it('kampanyası olan mağazaya yenisini eklemez, süresi yaklaşanı uzatır', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 1 });
    const updateMany = vi.fn().mockResolvedValue({ count: 0 });
    const findMany = vi.fn().mockResolvedValue([{ storeUserId: 'u2' }]);
    const db = { multiBuy: { createMany, updateMany, findMany } } as unknown as Pick<
      Database,
      'multiBuy'
    >;
    const owners = [
      { id: 'u1', handle: 'yuva' },
      { id: 'u2', handle: 'lodos' },
    ];
    await expect(writeDemoMultiBuys(db, 'TR', owners, NOW)).resolves.toBe(1);
    const endsAt = new Date('2027-06-24T09:00:00.000Z');
    expect(updateMany).toHaveBeenCalledWith({
      where: {
        storeUserId: { in: ['u2', 'u1'] },
        disabledAt: null,
        endsAt: { lt: new Date('2027-04-25T09:00:00.000Z') },
      },
      data: { endsAt },
    });
    expect(createMany).toHaveBeenCalledWith({
      data: [
        {
          storeUserId: 'u1',
          kind: 'QUANTITY',
          minQuantity: 2,
          payQuantity: null,
          percentBps: 1_000,
          categoryKey: null,
          startsAt: NOW,
          endsAt,
        },
      ],
    });
  });
});
