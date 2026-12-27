import { getMarketConfig, quoteOrder } from '@argus/config';
import { money } from '@argus/types';
import type { CouponTarget } from './coupon-apply.js';
import { releaseCoupon } from './coupon-release.js';
import type { CouponInput } from './coupons.schemas.js';
import { CouponsService } from './coupons.service.js';

const NOW = new Date('2027-03-27T09:00:00.000Z');
const DAY = 86_400_000;
const ID = '11111111-1111-4111-8111-111111111111';
const SELLER = { market: 'TR', userId: 'ayse' } as never;
const META = {} as never;

const row = (extra: object = {}) => ({
  id: ID,
  code: 'YAZ50',
  source: 'STORE',
  storeUserId: 'ayse',
  ownerId: null,
  kind: 'FIXED',
  amountMinor: 5_000n,
  percentBps: null,
  maxDiscountMinor: null,
  minBasketMinor: 10_000n,
  currency: 'TRY',
  startsAt: new Date(NOW.getTime() - DAY),
  endsAt: new Date(NOW.getTime() + DAY),
  disabledAt: null,
  usageLimit: null,
  perBuyerLimit: 1,
  listed: true,
  createdAt: NOW,
  redemptions: [],
  ...extra,
});

const used = (couponId: string, count: number, discountMinor: bigint | null = 0n) => ({
  couponId,
  _count: { _all: count },
  _sum: { discountMinor },
});

function setup() {
  const db = {
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
    coupon: {
      findUnique: vi.fn().mockResolvedValue(row()),
      findUniqueOrThrow: vi.fn().mockResolvedValue(row()),
      findFirst: vi.fn().mockResolvedValue(row()),
      findMany: vi.fn().mockResolvedValue([row()]),
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn(async ({ data }) => row(data)),
      update: vi.fn(async ({ data }) => row(data)),
    },
    couponRedemption: {
      count: vi.fn().mockResolvedValue(0),
      groupBy: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({ id: 'hak' }),
    },
    store: {
      findUnique: vi.fn().mockResolvedValue({ userId: 'ayse' }),
      findMany: vi.fn().mockResolvedValue([{ userId: 'ayse', slug: 'ayse', name: 'Ayşe' }]),
    },
    storeFollow: { findMany: vi.fn().mockResolvedValue([{ storeUserId: 'ayse' }]) },
  };
  db.$transaction.mockImplementation(async (run: (tx: typeof db) => unknown) => run(db));
  const audit = { record: vi.fn() };
  return { db, audit, service: new CouponsService({ db: () => db } as never, audit as never) };
}

const input = {
  item: money(100_000, 'TRY'),
  shipping: money(0, 'TRY'),
  shippingPayer: 'BUYER' as const,
  categoryKeys: ['fashion'],
};
const { payments } = getMarketConfig('TR');
const TARGET: CouponTarget = {
  sellerId: 'ayse',
  offerId: null,
  quote: quoteOrder(payments, input),
  discounted: (discount) => quoteOrder(payments, { ...input, discount }),
};

describe('kupon uygulama', () => {
  it('kodun yazımını düzeltir, indirimi hesaplar, hiçbir şey yazmaz', async () => {
    const { service, db } = setup();
    await expect(service.apply('TR', 'can', ' yaz50 ', [TARGET], NOW)).resolves.toMatchObject({
      couponId: ID,
      code: 'YAZ50',
      source: 'STORE',
      discountMinor: 5_000,
    });
    expect(db.couponRedemption.create).not.toHaveBeenCalled();
  });

  it.each([
    ['tanınmayan kod', null, 'couponNotFound'],
    ['başkasına özel', { ownerId: 'ece' }, 'couponNotFound'],
    ['kapatılmış', { disabledAt: NOW }, 'couponExpired'],
    ['süresi dolmuş', { endsAt: NOW }, 'couponExpired'],
    ['başlamamış', { startsAt: new Date(NOW.getTime() + 1) }, 'couponExpired'],
  ])('%s kupon geçmez', async (_, extra, reason) => {
    const { service, db } = setup();
    db.coupon.findUnique.mockResolvedValue(extra && row(extra));
    await expect(service.apply('TR', 'can', 'YAZ50', [TARGET], NOW)).rejects.toMatchObject({
      key: `payment.errors.${reason}`,
    });
  });

  it('bozuk kodda veritabanına bakılmaz', async () => {
    const { service, db } = setup();
    await expect(service.apply('TR', 'can', '!', [TARGET], NOW)).rejects.toMatchObject({
      key: 'payment.errors.couponNotFound',
    });
    expect(db.coupon.findUnique).not.toHaveBeenCalled();
  });

  it('aboneliği biten mağazanın kuponu geçmez', async () => {
    const { service, db } = setup();
    db.store.findMany.mockResolvedValue([]);
    await expect(service.apply('TR', 'can', 'YAZ50', [TARGET], NOW)).rejects.toMatchObject({
      key: 'payment.errors.couponExpired',
    });
  });

  it('hak ayrılırken sınırlara yeniden bakılır', async () => {
    const { service, db } = setup();
    const use = { couponId: ID, discountMinor: 5_000 };
    await expect(service.reserve(db as never, 'can', use, NOW)).resolves.toBe('hak');
    expect(db.couponRedemption.create).toHaveBeenCalledWith({
      data: { couponId: ID, buyerId: 'can', discountMinor: 5_000n },
    });
    db.couponRedemption.count.mockResolvedValueOnce(1);
    await expect(service.reserve(db as never, 'can', use, NOW)).rejects.toMatchObject({
      key: 'payment.errors.couponUsed',
    });
    db.coupon.findUniqueOrThrow.mockResolvedValue(row({ usageLimit: 3 }));
    db.couponRedemption.count.mockResolvedValueOnce(0).mockResolvedValueOnce(3);
    await expect(service.reserve(db as never, 'can', use, NOW)).rejects.toMatchObject({
      key: 'payment.errors.couponSoldOut',
    });
    db.couponRedemption.count.mockResolvedValueOnce(0).mockResolvedValueOnce(2);
    await expect(service.reserve(db as never, 'can', use, NOW)).resolves.toBe('hak');
  });
});

describe('alıcının listeleri', () => {
  it('mağaza sayfası: hakkı biten görünmez, mağaza başına en çok altı kupon', async () => {
    const { service, db } = setup();
    db.coupon.findMany.mockResolvedValue([
      row({ id: 'biten', code: 'BITEN', usageLimit: 2 }),
      row({ id: 'kalan', code: 'KALAN', usageLimit: 2 }),
      ...Array.from({ length: 7 }, (_, i) => row({ id: `k${i}`, code: `KUPON${i}` })),
      row({ id: 'kapali', code: 'KAPALI', storeUserId: 'eski' }),
    ]);
    db.couponRedemption.groupBy.mockResolvedValue([used('biten', 2), used('kalan', 1)]);
    const { items } = await service.ofSlug('TR', 'ayse', NOW);
    expect(items.map((item) => item.code)).toEqual([
      'KALAN',
      'KUPON0',
      'KUPON1',
      'KUPON2',
      'KUPON3',
      'KUPON4',
    ]);
    expect(items[0]).toMatchObject({
      amount: { amountMinor: 5_000, currency: 'TRY' },
      maxDiscount: null,
      personal: false,
      store: { slug: 'ayse', name: 'Ayşe' },
    });
  });

  it('bilinmeyen ve kuponsuz mağazada liste boştur', async () => {
    const { service, db } = setup();
    db.store.findUnique.mockResolvedValueOnce(null);
    await expect(service.ofSlug('TR', 'yok', NOW)).resolves.toEqual({ items: [] });
    db.coupon.findMany.mockResolvedValue([]);
    await expect(service.ofSlug('TR', 'ayse', NOW)).resolves.toEqual({ items: [] });
    expect((await service.listed('TR', [], NOW)).size).toBe(0);
  });

  it('Kuponlarım: kişiye özel üstte; kullanılmış ve kapalı mağazanınki görünmez', async () => {
    const { service, db } = setup();
    db.coupon.findMany.mockResolvedValue([
      row({ code: 'MAGAZA' }),
      row({ code: 'KULLANILDI', redemptions: [{ id: 'hak' }] }),
      row({ code: 'KAPALI', storeUserId: 'eski' }),
      row({ code: 'ARGUS50', source: 'PLATFORM', storeUserId: null, ownerId: 'can' }),
    ]);
    const { items } = await service.mine({ market: 'TR', userId: 'can' } as never, NOW);
    expect(items.map(({ code, personal, store }) => [code, personal, store?.name])).toEqual([
      ['ARGUS50', true, undefined],
      ['MAGAZA', false, 'Ayşe'],
    ]);
  });
});

describe('kupon yönetimi', () => {
  const fixed: CouponInput = {
    kind: 'FIXED',
    code: 'yaz50',
    amountMinor: 5_000,
    minBasketMinor: 10_000,
    days: 30,
    listed: true,
  };
  const percent: CouponInput = {
    kind: 'PERCENT',
    code: 'YUZDE10',
    percentBps: 1_000,
    maxDiscountMinor: 20_000,
    minBasketMinor: 0,
    days: 30,
    usageLimit: 5,
    listed: false,
  };

  it('mağaza sabit ve yüzde kupon açar, işlem kaydı düşer', async () => {
    const { service, db, audit } = setup();
    await expect(service.createForStore(SELLER, fixed, META, NOW)).resolves.toMatchObject({
      code: 'YAZ50',
      state: 'ACTIVE',
      used: 0,
      given: { amountMinor: 0, currency: 'TRY' },
    });
    expect(db.coupon.create.mock.calls[0]![0].data).toMatchObject({
      source: 'STORE',
      storeUserId: 'ayse',
      amountMinor: 5_000n,
      percentBps: null,
      usageLimit: null,
      endsAt: new Date(NOW.getTime() + 30 * DAY),
    });
    await service.createForStore(SELLER, percent, META, NOW);
    expect(db.coupon.create.mock.calls[1]![0].data).toMatchObject({
      amountMinor: null,
      percentBps: 1_000,
      maxDiscountMinor: 20_000n,
      usageLimit: 5,
    });
    expect(audit.record).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['bozuk kod', { ...fixed, code: '!' }, 'code', 'invalid_value'],
    ['Argus önekli kod', { ...fixed, code: 'ARGUS50' }, 'code', 'reserved'],
    ['uzun süre', { ...fixed, days: 91 }, 'days', 'too_big'],
    ['üst payı aşan yüzde', { ...percent, percentBps: 8_000 }, 'percentBps', 'too_big'],
    ['alt sınırı düşük', { ...fixed, minBasketMinor: 7_000 }, 'minBasketMinor', 'too_small'],
  ] as const)('mağaza kuponu, %s: alan hatası', async (_, value, field, code) => {
    const { service, db } = setup();
    await expect(service.createForStore(SELLER, value, META, NOW)).rejects.toMatchObject({
      details: { fields: [{ field, code }] },
    });
    expect(db.coupon.create).not.toHaveBeenCalled();
  });

  it('mağazası etkin olmayan, sınırı dolan ve alınmış kod', async () => {
    const { service, db } = setup();
    db.store.findMany.mockResolvedValueOnce([]);
    await expect(service.createForStore(SELLER, fixed, META, NOW)).rejects.toMatchObject({
      key: 'payment.errors.couponStoreInactive',
    });
    db.coupon.count.mockResolvedValueOnce(10);
    await expect(service.createForStore(SELLER, fixed, META, NOW)).rejects.toMatchObject({
      key: 'payment.errors.couponLimit',
      details: { values: { max: 10 } },
    });
    db.coupon.create.mockRejectedValueOnce({ code: 'P2002' });
    await expect(service.createForStore(SELLER, fixed, META, NOW)).rejects.toMatchObject({
      key: 'payment.errors.couponCodeTaken',
    });
    db.coupon.create.mockRejectedValueOnce(new Error('db'));
    await expect(service.createForStore(SELLER, fixed, META, NOW)).rejects.toThrow('db');
  });

  it('Argus kuponu önek ister ve mağazaya bağlanmaz', async () => {
    const { service, db } = setup();
    await expect(service.createForPlatform('BG', SELLER, fixed, META, NOW)).rejects.toMatchObject({
      details: { fields: [{ field: 'code', code: 'prefix' }] },
    });
    await expect(
      service.createForPlatform('BG', SELLER, { ...fixed, code: 'ARGUS5', days: 91 }, META, NOW),
    ).rejects.toMatchObject({ details: { fields: [{ field: 'days', code: 'too_big' }] } });
    await expect(
      service.createForPlatform('BG', SELLER, { ...fixed, code: 'ARGUS5' }, META, NOW),
    ).resolves.toMatchObject({ code: 'ARGUS5', source: 'PLATFORM', store: null });
    expect(db.coupon.create.mock.calls[0]![0].data).toMatchObject({
      storeUserId: null,
      currency: 'EUR',
      createdByMarket: 'TR',
    });
  });

  it('kapatma: yalnızca kendi kuponu, bir kez kaydedilir', async () => {
    const { service, db, audit } = setup();
    await expect(service.disableForStore(SELLER, ID, META, NOW)).resolves.toMatchObject({
      state: 'DISABLED',
    });
    expect(db.coupon.findFirst).toHaveBeenCalledWith({
      where: { id: ID, storeUserId: 'ayse', ownerId: null },
    });
    db.coupon.findFirst.mockResolvedValueOnce(row({ disabledAt: NOW }));
    await service.disableForPlatform('TR', SELLER, ID, META, NOW);
    expect(audit.record).toHaveBeenCalledOnce();
    db.coupon.findFirst.mockResolvedValueOnce(null);
    await expect(service.disableForStore(SELLER, ID, META, NOW)).rejects.toMatchObject({
      status: 404,
    });
    await expect(service.disableForStore(SELLER, 'x', META, NOW)).rejects.toMatchObject({
      status: 404,
    });
  });

  it('panel listeleri: durum, kullanım ve sayfalama', async () => {
    const { service, db } = setup();
    db.coupon.findMany.mockResolvedValue([
      row({ id: 'acik' }),
      row({ id: 'dolu', usageLimit: 2 }),
      row({ id: 'eski', endsAt: NOW }),
    ]);
    db.couponRedemption.groupBy.mockResolvedValue([
      used('dolu', 2, 10_000n),
      used('acik', 1, null),
    ]);
    const mine = await service.ofStore(SELLER, NOW);
    expect(mine).toMatchObject({ enabled: true, limits: { maxActive: 10, maxDays: 90 } });
    expect(mine.items.map(({ state, used: count, given }) => [state, count, given])).toEqual([
      ['ACTIVE', 1, { amountMinor: 0, currency: 'TRY' }],
      ['SOLD_OUT', 2, { amountMinor: 10_000, currency: 'TRY' }],
      ['ENDED', 0, { amountMinor: 0, currency: 'TRY' }],
    ]);
    db.store.findMany.mockResolvedValue([]);
    db.coupon.findMany.mockResolvedValue(Array.from({ length: 26 }, () => row()));
    const page = await service.adminList('TR', { source: 'STORE', page: 1 }, NOW);
    expect(page.items).toHaveLength(25);
    expect(page).toMatchObject({ hasMore: true, currency: 'TRY' });
    expect(page.items[0]!.store).toBeNull();
    db.coupon.findMany.mockResolvedValue([]);
    await expect(service.adminList('TR', { page: 0 }, NOW)).resolves.toMatchObject({
      items: [],
      hasMore: false,
    });
  });
});

describe('hakkın geri dönüşü', () => {
  function transaction(open: number, released: number) {
    return {
      $queryRaw: vi.fn(),
      order: { count: vi.fn().mockResolvedValue(open) },
      couponRedemption: { updateMany: vi.fn().mockResolvedValue({ count: released }) },
      coupon: { updateMany: vi.fn() },
    };
  }

  it('bütün siparişler kapanınca döner; kişiye özel kuponun süresi uzar', async () => {
    const tx = transaction(0, 1);
    await expect(releaseCoupon(tx as never, 'hak', NOW, 14)).resolves.toBe(true);
    const endsAt = new Date(NOW.getTime() + 14 * DAY);
    expect(tx.coupon.updateMany).toHaveBeenCalledWith({
      where: {
        redemptions: { some: { id: 'hak' } },
        ownerId: { not: null },
        endsAt: { lt: endsAt },
      },
      data: { endsAt },
    });
  });

  it.each([
    ['açık sipariş var', 1, 1],
    ['hak zaten dönmüş', 0, 0],
  ])('%s: değişmez', async (_, open, released) => {
    const tx = transaction(open, released);
    await expect(releaseCoupon(tx as never, 'hak', NOW, 14)).resolves.toBe(false);
    expect(tx.coupon.updateMany).not.toHaveBeenCalled();
  });
});
