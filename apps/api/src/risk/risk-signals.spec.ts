import { getMarketConfig } from '@argus/config';
import { describe, expect, it } from 'vitest';
import {
  priceDropBps,
  scoreListing,
  scoreOrder,
  type ActorFacts,
  type OrderFacts,
} from './risk-signals.js';

const config = getMarketConfig('TR').fraud;
const clean: ActorFacts = {
  accountAgeDays: 400,
  sharedIpAccounts: 0,
  sharedDeviceAccounts: 0,
  anonymousIp: false,
  offPlatformStrikes: 0,
};
const order: OrderFacts = {
  amountMinor: 50_000n,
  buyer: clean,
  sellerAccountAgeDays: 400,
  sellerOffPlatformStrikes: 0,
  sameParty: false,
  priceDropBps: 0,
  duplicatePhoto: false,
  recentOrders: 1,
};
const codes = (r: { signals: readonly { code: string }[] }) => r.signals.map((s) => s.code);

describe('scoreOrder', () => {
  it('temiz sipariş: skor 0, inceleme yok', () => {
    expect(scoreOrder(config, order)).toEqual({ score: 0, signals: [], review: false });
  });

  it('yeni hesap yalnızca yüksek tutarda sinyal verir', () => {
    const young = { ...order, buyer: { ...clean, accountAgeDays: 2 }, sellerAccountAgeDays: 1 };
    expect(scoreOrder(config, young).score).toBe(0);
    const high = scoreOrder(config, { ...young, amountMinor: BigInt(config.highAmountMinor) });
    expect(codes(high)).toEqual(['NEW_BUYER_HIGH_AMOUNT', 'NEW_SELLER_HIGH_AMOUNT']);
    expect(high.score).toBe(55);
    expect(high.review).toBe(false);
    expect(high.signals[0]).toEqual({ code: 'NEW_BUYER_HIGH_AMOUNT', weight: 25, value: 2 });
  });

  it('eşikler: paylaşılan IP/cihaz, fiyat düşüşü, hız; eşik altı sinyal yok', () => {
    const below = scoreOrder(config, {
      ...order,
      buyer: { ...clean, sharedIpAccounts: 2, sharedDeviceAccounts: 1 },
      priceDropBps: 2999,
      recentOrders: 4,
    });
    expect(below.score).toBe(0);
    const at = scoreOrder(config, {
      ...order,
      buyer: { ...clean, sharedIpAccounts: 3, sharedDeviceAccounts: 2 },
      priceDropBps: 3000,
      recentOrders: 5,
    });
    expect(codes(at)).toEqual(['SHARED_IP', 'SHARED_DEVICE', 'PRICE_DROP', 'ORDER_VELOCITY']);
    expect(at.signals.find((s) => s.code === 'PRICE_DROP')?.value).toBe(30);
    expect(at.score).toBe(80);
    expect(at.review).toBe(true);
  });

  it('skor 100 ile sınırlı; ihlaller iki taraftan toplanır', () => {
    const worst = scoreOrder(config, {
      ...order,
      amountMinor: 10n ** 12n,
      buyer: {
        accountAgeDays: 0,
        sharedIpAccounts: 9,
        sharedDeviceAccounts: 9,
        anonymousIp: true,
        offPlatformStrikes: 1,
      },
      sellerAccountAgeDays: 0,
      sellerOffPlatformStrikes: 2,
      sameParty: true,
      priceDropBps: 9000,
      duplicatePhoto: true,
      recentOrders: 50,
    });
    expect(worst.score).toBe(100);
    expect(worst.signals.find((s) => s.code === 'OFF_PLATFORM')?.value).toBe(3);
  });

  it('ağırlığı 0 olan sinyal kayda girmez', () => {
    const off = { ...config, weights: { ...config.weights, ANONYMOUS_IP: 0 } };
    const result = scoreOrder(off, { ...order, buyer: { ...clean, anonymousIp: true } });
    expect(result).toEqual({ score: 0, signals: [], review: false });
  });
});

describe('scoreListing', () => {
  it('yeni satıcı + yüksek fiyat + paylaşılan cihaz incelemeye düşer', () => {
    const result = scoreListing(config, {
      priceMinor: BigInt(config.highAmountMinor),
      seller: { ...clean, accountAgeDays: 0, sharedDeviceAccounts: 2 },
      recentListings: 1,
    });
    expect(codes(result)).toEqual(['NEW_SELLER_HIGH_AMOUNT', 'SHARED_DEVICE']);
    expect(result.review).toBe(false);
    const fast = scoreListing(config, {
      priceMinor: null,
      seller: { ...clean, accountAgeDays: 0, sharedDeviceAccounts: 2, anonymousIp: true },
      recentListings: 10,
    });
    expect(codes(fast)).toEqual(['SHARED_DEVICE', 'ANONYMOUS_IP', 'LISTING_VELOCITY']);
    expect(fast.review).toBe(true);
  });
});

describe('priceDropBps', () => {
  it('penceredeki en yüksek fiyattan güncel fiyata düşüş', () => {
    expect(priceDropBps(700n, [])).toBe(0);
    expect(
      priceDropBps(700n, [
        { oldPriceMinor: 1000n, newPriceMinor: 900n },
        { oldPriceMinor: 900n, newPriceMinor: 700n },
      ]),
    ).toBe(3000);
    // Artış düşüş sayılmaz.
    expect(priceDropBps(1200n, [{ oldPriceMinor: 1000n, newPriceMinor: 1200n }])).toBe(0);
  });
});
