import { getMarketConfig } from '@argus/config';
import {
  addressBody,
  canSafePay,
  checkoutFulfillments,
  EMPTY_ADDRESS,
  effectiveAddress,
  inApp,
  listingFulfillments,
  needsAddress,
  pointCarriers,
  siteBuyUrl,
  type QuoteResult,
} from './checkout';
import { checkoutParams } from './use-checkout';

const TR = getMarketConfig('TR');
const BG = getMarketConfig('BG');
const BASE = {
  safePayment: true,
  status: 'ACTIVE',
  paymentsEnabled: true,
  listingMarket: 'TR',
  viewerMarket: 'TR',
  isOwner: false,
};

describe('canSafePay', () => {
  it('yalnızca açık, aynı markette ve başkasının ilanında', () => {
    expect(canSafePay(BASE)).toBe(true);
    expect(canSafePay({ ...BASE, safePayment: false })).toBe(false);
    expect(canSafePay({ ...BASE, status: 'SOLD' })).toBe(false);
    expect(canSafePay({ ...BASE, paymentsEnabled: false })).toBe(false);
    expect(canSafePay({ ...BASE, viewerMarket: 'BG' })).toBe(false);
    expect(canSafePay({ ...BASE, isOwner: true })).toBe(false);
  });
});

describe('checkoutFulfillments', () => {
  const physical = { delivery: ['SHIPPING', 'PICKUP'], deposit: null, categoryKeys: ['bikes'] };

  it('TR: kargo ve elden; kapıda ödeme yok', () => {
    expect(checkoutFulfillments(physical, TR)).toEqual(['SHIPPING', 'PICKUP']);
    expect(checkoutFulfillments({ ...physical, delivery: ['PICKUP'] }, TR)).toEqual(['PICKUP']);
  });

  it('BG: kargolu ilanda kapıda ödeme de', () => {
    expect(checkoutFulfillments(physical, BG)).toEqual(['SHIPPING', 'PICKUP', 'CASH_ON_DELIVERY']);
    expect(checkoutFulfillments({ ...physical, delivery: ['PICKUP'] }, BG)).toEqual(['PICKUP']);
  });

  it('dijital ve kapora', () => {
    expect(checkoutFulfillments({ ...physical, delivery: ['DIGITAL'] }, TR)).toEqual(['DIGITAL']);
    const car = { delivery: ['PICKUP'], deposit: null, categoryKeys: ['vehicles', 'cars'] };
    expect(checkoutFulfillments(car, TR)).toEqual([]);
    expect(
      checkoutFulfillments({ ...car, deposit: { amountMinor: 1, currency: 'TRY' } }, TR),
    ).toEqual(['DEPOSIT']);
  });

  it('ilandan: kategori anahtarları yoldan, teslim yoksa boş', () => {
    const listing = {
      delivery: undefined,
      deposit: { amountMinor: 1, currency: 'TRY' as const },
      category: {
        id: 'c',
        listingType: 'VEHICLE' as const,
        path: [
          { id: 'a', key: 'vehicles', name: 'Vasıta' },
          { id: 'b', name: 'Otomobil' },
        ],
      },
    };
    expect(listingFulfillments(listing, TR)).toEqual(['DEPOSIT']);
    expect(
      listingFulfillments({ ...listing, category: { ...listing.category, path: [] } }, TR),
    ).toEqual([]);
  });
});

describe('yardımcılar', () => {
  it('uygulamada tamamlanabilenler ve adres', () => {
    expect(inApp(['SHIPPING', 'PICKUP', 'CASH_ON_DELIVERY'])).toBe(true);
    expect(inApp(['DIGITAL'])).toBe(false);
    expect(inApp(['DEPOSIT'])).toBe(false);
    expect(inApp([])).toBe(false);
    expect(needsAddress('SHIPPING')).toBe(true);
    expect(needsAddress('CASH_ON_DELIVERY')).toBe(true);
    expect(needsAddress('PICKUP')).toBe(false);
  });

  it('ofis firmaları: kapalıysa yok, kapıda ödemede süzülür', () => {
    const quote = {
      pointDelivery: { enabled: true, carriers: ['econt', 'speedy', 'boxnow'] },
    } as unknown as QuoteResult;
    expect(pointCarriers(quote, false, ['econt', 'speedy'])).toEqual(['econt', 'speedy', 'boxnow']);
    expect(pointCarriers(quote, true, ['econt', 'speedy'])).toEqual(['econt', 'speedy']);
    const off = {
      pointDelivery: { enabled: false, carriers: ['econt'] },
    } as unknown as QuoteResult;
    expect(pointCarriers(off, false, [])).toEqual([]);
  });

  it('gönderilecek adres türü ve firma', () => {
    const point = { ...EMPTY_ADDRESS, kind: 'POINT' as const, carrier: 'boxnow' as const };
    expect(effectiveAddress(point, []).kind).toBe('ADDRESS');
    expect(effectiveAddress(point, ['econt', 'speedy']).carrier).toBe('econt');
    expect(effectiveAddress(point, ['boxnow'])).toBe(point);
    expect(effectiveAddress(EMPTY_ADDRESS, ['econt'])).toBe(EMPTY_ADDRESS);
  });

  it('adres gövdesi: boş alanlar gönderilmez, değerler kırpılır', () => {
    expect(
      addressBody({
        ...EMPTY_ADDRESS,
        fullName: ' Ayşe Yılmaz ',
        phone: '05321234567',
        place: { id: 'p1', name: 'Kadıköy' },
        line: 'Moda Cd. 1',
        pointCode: 'X1',
      }),
    ).toEqual({
      kind: 'ADDRESS',
      fullName: 'Ayşe Yılmaz',
      phone: '05321234567',
      placeId: 'p1',
      line: 'Moda Cd. 1',
    });
    expect(
      addressBody({
        ...EMPTY_ADDRESS,
        kind: 'POINT',
        fullName: 'Ivan',
        phone: '+359888123456',
        carrier: 'econt',
        pointCode: 'SOF-1',
        line: 'yok sayılır',
      }),
    ).toEqual({
      kind: 'POINT',
      fullName: 'Ivan',
      phone: '+359888123456',
      carrier: 'econt',
      pointCode: 'SOF-1',
    });
  });

  it('sitedeki satın alma adresi (teklifle)', () => {
    const id = '00000000-0000-4000-8000-000000000009';
    expect(siteBuyUrl('https://argus.com.tr', 'tr', id)).toBe(
      `https://argus.com.tr/tr/satin-al/${id}`,
    );
    expect(siteBuyUrl('https://argus.bg', 'bg', id, 'bg_o1')).toBe(
      `https://argus.bg/bg/kupi/${id}?offer=bg_o1`,
    );
  });

  it('ekran parametreleri doğrulanır', () => {
    const id = '00000000-0000-4000-8000-000000000009';
    const offer = 'tr_00000000-0000-4000-8000-0000000000f1';
    expect(checkoutParams(id, offer)).toEqual({ listingId: id, offerId: offer });
    expect(checkoutParams(id, 'x')).toEqual({ listingId: id, offerId: undefined });
    expect(checkoutParams('../x', undefined)).toEqual({ listingId: null, offerId: undefined });
    expect(checkoutParams(['a'], undefined).listingId).toBeNull();
  });
});
