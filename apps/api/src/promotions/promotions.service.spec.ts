import { getMarketConfig } from '@argus/config';
import { encodeId } from '@argus/types';
import { memoryRouter } from '../../test/memory-db.js';
import { rejection } from '../../test/kyc-helpers.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { account, ledger } from '../ledger/ledger.js';
import { DevPaymentProvider } from '../payments/dev-payment.provider.js';
import { PaymentProviders } from '../payments/payment.provider.js';
import { PaymentWebhooksService } from '../payments/payment-webhooks.service.js';
import { localSettlementRecords } from '../payments/settlement-records.js';
import { cardHighlights } from './promotion-highlights.js';
import { PromotionsService } from './promotions.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const SELLER = id(1);
const OTHER = id(2);
const LISTING = id(10);
const SECRETS = { TR: 'secret-tr-'.padEnd(40, 'x'), BG: 'secret-bg-'.padEnd(40, 'y') };
const BASE = { TR: 'http://tr.localhost:3000', BG: 'http://bg.localhost:3000' };
const CONTEXT = { locale: 'tr' as const, ip: '203.0.113.5' };
const DAY = 86_400_000;
const prices = getMarketConfig('TR').promotions.products;
const SHOWCASE_7 = prices.SHOWCASE![0]!.priceMinor;
const URGENT_7 = prices.URGENT![0]!.priceMinor;

const auth = (userId = SELLER): AuthUser => ({
  userId,
  publicId: encodeId('TR', userId),
  market: 'TR',
  sessionId: id(99),
});

async function setup(options: { status?: string; balance?: bigint; subMerchant?: boolean } = {}) {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const db = dbs.TR;
  const dev = new DevPaymentProvider(SECRETS, BASE, () => new Date());
  const providers = new PaymentProviders({ TR: dev, BG: dev });
  const chargeDirect = vi.spyOn(dev, 'chargeDirect');
  const pii = { decrypt: (_m: string, v: string) => v.replace(/^enc:/, '') };
  const env = { APP_BASE_URL_TR: BASE.TR, APP_BASE_URL_BG: BASE.BG };
  const service = new PromotionsService(databases, providers, pii as never, env as never);
  const webhooks = new PaymentWebhooksService(databases, providers, {} as never, {} as never);
  await db.user.create({ data: { id: SELLER, emailEnc: 'enc:satici@example.com' } });
  await db.listing.create({
    data: {
      id: LISTING,
      sellerId: SELLER,
      title: 'Yeşil kazak',
      status: options.status ?? 'ACTIVE',
      currency: 'TRY',
    },
  });
  if (options.subMerchant !== false) {
    await db.subMerchant.create({
      data: { userId: SELLER, provider: 'dev', providerRef: 'dev-sm-1', status: 'ACTIVE' },
    });
  }
  if (options.balance) {
    await ledger.post(db as never, {
      kind: 'test_credit',
      idempotencyKey: 'test:credit',
      currency: 'TRY',
      lines: [
        { account: account.escrow, amountMinor: -options.balance },
        { account: account.sellerAvailable(SELLER), amountMinor: options.balance },
      ],
    });
  }
  const balance = (ref = account.sellerAvailable(SELLER)) => ledger.balance(db as never, ref);
  /** Geliştirme ödeme sayfasının sonucu, imzalı bildirim olarak. */
  const complete = async (sessionRef: string, outcome: 'success' | 'failure') => {
    const purchase = await db.promotionPurchase.findUnique({ where: { sessionRef } });
    const { headers, rawBody } = dev.simulate(
      {
        sessionRef,
        market: 'TR',
        paymentId: purchase!.id as string,
        amountMinor: Number(purchase!.amountMinor),
        currency: 'TRY',
        returnUrl: '',
      },
      outcome,
    );
    return webhooks.handle('TR', 'dev', headers, rawBody);
  };
  return { db, service, chargeDirect, balance, complete };
}

const items = [
  { kind: 'SHOWCASE' as const, days: 7 },
  { kind: 'URGENT' as const, days: 7 },
];

describe('doping satın alma: cüzdan', () => {
  it('bakiyeden düşer, gelir hesabına yazılır, dopingler ilana uygulanır', async () => {
    const s = await setup({ balance: 100_000n });
    const now = new Date();
    const result = await s.service.purchase(
      auth(),
      LISTING,
      'promo-key-0001',
      { items, method: 'WALLET' },
      CONTEXT,
      now,
    );
    expect(result.redirectUrl).toBeNull();
    expect(result.purchase).toMatchObject({
      status: 'PAID',
      method: 'WALLET',
      amount: { amountMinor: SHOWCASE_7 + URGENT_7, currency: 'TRY' },
    });
    expect(await s.balance()).toBe(100_000n - BigInt(SHOWCASE_7 + URGENT_7));
    expect(await s.balance(account.promotionRevenue)).toBe(BigInt(SHOWCASE_7 + URGENT_7));
    const rows = s.db.listingPromotion.rows;
    expect(rows.map((r) => [r.kind, r.days])).toEqual([
      ['SHOWCASE', 7],
      ['URGENT', 7],
    ]);
    expect(rows[0]!.endsAt).toEqual(new Date(now.getTime() + 7 * DAY));
    expect((await cardHighlights(s.db as never, [LISTING])).get(LISTING)).toEqual({
      urgent: true,
      bold: false,
      frame: false,
    });

    // Aynı anahtar: ikinci kez ödenmez.
    await s.service.purchase(
      auth(),
      LISTING,
      'promo-key-0001',
      { items, method: 'WALLET' },
      CONTEXT,
      now,
    );
    expect(s.db.promotionPurchase.rows).toHaveLength(1);

    // Uzatma: aynı ürün önceki bitişten başlar.
    await s.service.purchase(
      auth(),
      LISTING,
      'promo-key-0002',
      { items: [{ kind: 'URGENT', days: 7 }], method: 'WALLET' },
      CONTEXT,
      now,
    );
    const urgent = s.db.listingPromotion.rows.filter((r) => r.kind === 'URGENT');
    expect(urgent[1]!.startsAt).toEqual(urgent[0]!.endsAt);

    const options = await s.service.options(auth(), LISTING, now);
    expect(options.products.find((p) => p.kind === 'URGENT')?.activeUntil).toBe(
      new Date(now.getTime() + 14 * DAY).toISOString(),
    );
    expect(options.purchases).toHaveLength(2);
  });

  it('bakiye yetmezse veya satıcı kaydı yoksa hiçbir şey yazılmaz', async () => {
    const s = await setup({ balance: 1_000n });
    const error = await rejection(
      s.service.purchase(auth(), LISTING, 'promo-key-0003', { items, method: 'WALLET' }, CONTEXT),
    );
    expect(error.key).toBe('payment.errors.insufficientBalance');
    expect(s.db.promotionPurchase.rows).toHaveLength(0);
    expect(s.db.listingPromotion.rows).toHaveLength(0);
    expect(await s.balance()).toBe(1_000n);

    const t = await setup({ subMerchant: false });
    expect(
      (
        await rejection(
          t.service.purchase(
            auth(),
            LISTING,
            'promo-key-0004',
            { items, method: 'WALLET' },
            CONTEXT,
          ),
        )
      ).key,
    ).toBe('payment.errors.insufficientBalance');
  });
});

describe('doping satın alma: kart', () => {
  it('emanetsiz ödeme oturumu; başarı bildirimi kesinleştirir, tekrar bildirim etkisiz', async () => {
    const s = await setup();
    const result = await s.service.purchase(
      auth(),
      LISTING,
      'promo-key-0010',
      { items: [{ kind: 'TOP', days: 7 }], method: 'CARD' },
      CONTEXT,
    );
    expect(result.purchase.status).toBe('PENDING');
    expect(result.redirectUrl).toMatch(/^http:\/\/tr\.localhost:3000\/tr\/dev-payment\/dev_tr_/);
    expect(s.chargeDirect).toHaveBeenCalledWith(
      expect.objectContaining({
        description: 'Yeşil kazak',
        buyer: { userId: SELLER, email: 'satici@example.com', ip: CONTEXT.ip },
        returnUrl: `${BASE.TR}/tr/hesabim/ilanlar/${LISTING}/one-cikar`,
      }),
    );
    expect(s.db.listingPromotion.rows).toHaveLength(0);

    const sessionRef = s.db.promotionPurchase.rows[0]!.sessionRef as string;
    await s.complete(sessionRef, 'success');
    const purchase = s.db.promotionPurchase.rows[0]!;
    expect(purchase).toMatchObject({ status: 'PAID', providerRef: expect.stringMatching(/^dev-/) });
    expect(s.db.listingPromotion.rows.map((r) => r.kind)).toEqual(['TOP']);
    const price = BigInt(prices.TOP![0]!.priceMinor);
    expect(await s.balance(account.buyerPayments)).toBe(-price);
    expect(await s.balance(account.promotionRevenue)).toBe(price);

    expect((await s.complete(sessionRef, 'success')).duplicate).toBe(true);
    expect(s.db.listingPromotion.rows).toHaveLength(1);

    // Mutabakat: kart ödemesi kuruluşta tahsilat.
    const records = await localSettlementRecords(
      s.db as never,
      new Date(Date.now() - DAY),
      new Date(Date.now() + DAY),
    );
    expect(records).toContainEqual({
      entity: 'charge',
      reference: purchase.providerRef,
      amountMinor: Number(price),
      currency: 'TRY',
    });
  });

  it('kart reddi: alım başarısız, ilana doping yazılmaz', async () => {
    const s = await setup();
    await s.service.purchase(
      auth(),
      LISTING,
      'promo-key-0011',
      { items: [{ kind: 'BOLD', days: 7 }], method: 'CARD' },
      CONTEXT,
    );
    await s.complete(s.db.promotionPurchase.rows[0]!.sessionRef as string, 'failure');
    expect(s.db.promotionPurchase.rows[0]).toMatchObject({
      status: 'FAILED',
      failureCode: 'card_declined',
    });
    expect(s.db.listingPromotion.rows).toHaveLength(0);
    expect(await s.balance(account.promotionRevenue)).toBe(0n);
  });
});

describe('doping kuralları', () => {
  it('yayında olmayan, başkasının ilanı, satılmayan süre, anahtarsız istek', async () => {
    const passive = await setup({ status: 'PASSIVE' });
    expect(
      (
        await rejection(
          passive.service.purchase(
            auth(),
            LISTING,
            'promo-key-0020',
            { items, method: 'CARD' },
            CONTEXT,
          ),
        )
      ).key,
    ).toBe('listing.errors.promotionNotActive');

    const s = await setup({ balance: 1_000_000n });
    expect(
      (
        await rejection(
          s.service.purchase(
            auth(OTHER),
            LISTING,
            'promo-key-0021',
            { items, method: 'CARD' },
            CONTEXT,
          ),
        )
      ).key,
    ).toBe('listing.errors.notFound');
    expect((await rejection(s.service.options(auth(OTHER), LISTING))).key).toBe(
      'listing.errors.notFound',
    );
    const unavailable = await rejection(
      s.service.purchase(
        auth(),
        LISTING,
        'promo-key-0022',
        { items: [{ kind: 'URGENT', days: 30 }], method: 'WALLET' },
        CONTEXT,
      ),
    );
    expect(unavailable).toMatchObject({
      key: 'listing.errors.promotionUnavailable',
      status: 422,
    });
    expect(
      (
        await rejection(
          s.service.purchase(auth(), LISTING, undefined, { items, method: 'WALLET' }, CONTEXT),
        )
      ).key,
    ).toBe('payment.errors.idempotencyKeyRequired');

    // `maxDaysAhead` (90): 30 + 30 + 30 olur, dördüncü 30 gün olmaz.
    for (const [n, expected] of [
      [1, 'PAID'],
      [2, 'PAID'],
      [3, 'PAID'],
    ] as const) {
      const result = await s.service.purchase(
        auth(),
        LISTING,
        `promo-key-010${n}`,
        { items: [{ kind: 'TOP', days: 30 }], method: 'WALLET' },
        CONTEXT,
      );
      expect(result.purchase.status).toBe(expected);
    }
    expect(
      (
        await rejection(
          s.service.purchase(
            auth(),
            LISTING,
            'promo-key-0104',
            { items: [{ kind: 'TOP', days: 30 }], method: 'WALLET' },
            CONTEXT,
          ),
        )
      ).key,
    ).toBe('listing.errors.promotionTooLong');
  });
});

describe('finans ekranı', () => {
  it('yalnızca ödenmişler, dönem süzgeci, toplam', async () => {
    const s = await setup({ balance: 1_000_000n });
    await s.service.purchase(
      auth(),
      LISTING,
      'promo-key-0030',
      { items, method: 'WALLET' },
      CONTEXT,
    );
    await s.service.purchase(
      auth(),
      LISTING,
      'promo-key-0031',
      { items: [{ kind: 'FRAME', days: 7 }], method: 'CARD' },
      CONTEXT,
    );
    const paid = await s.service.list('TR', { page: 0 });
    expect(paid.items).toHaveLength(1);
    expect(paid).toMatchObject({
      count: 1,
      hasMore: false,
      sum: { amountMinor: SHOWCASE_7 + URGENT_7, currency: 'TRY' },
    });
    expect(paid.items[0]).toMatchObject({
      sellerId: encodeId('TR', SELLER),
      listingId: LISTING,
      items: [
        { kind: 'SHOWCASE', days: 7, price: { amountMinor: SHOWCASE_7 } },
        { kind: 'URGENT', days: 7 },
      ],
    });
    expect((await s.service.list('TR', { status: 'PENDING', page: 0 })).count).toBe(1);
    expect((await s.service.list('TR', { period: '2020-01', page: 0 })).count).toBe(0);
  });
});

describe('doping satın alma: mağaza kredisi (ADR-0058)', () => {
  const ROOT = id(40);
  const CARS = id(41);
  const credit = getMarketConfig('TR').stores.plans.find(
    (p) => p.code === 'gallery',
  )!.monthlyCreditMinor;

  async function withStore(plan = 'gallery') {
    const s = await setup();
    await s.db.category.create({
      data: { id: ROOT, key: 'vehicles', path: `/${ROOT}/`, depth: 0 },
    });
    await s.db.category.create({
      data: { id: CARS, key: 'cars', path: `/${ROOT}/${CARS}/`, depth: 1 },
    });
    await s.db.listing.update({ where: { id: LISTING }, data: { categoryId: CARS } });
    const now = new Date('2027-02-01T00:00:00Z');
    await s.db.storeSubscription.create({
      data: {
        userId: SELLER,
        plan,
        startsAt: new Date('2027-01-10T00:00:00Z'),
        endsAt: new Date('2027-04-10T00:00:00Z'),
        renewMonths: 3,
      },
    });
    return { ...s, now };
  }

  it('ayın kredisinden ödenir; defter ve fatura yok; ay dolunca yeniden', async () => {
    const s = await withStore();
    const options = await s.service.options(auth(), LISTING, s.now);
    expect(options.credit).toEqual({
      available: { amountMinor: credit, currency: 'TRY' },
      renewsAt: '2027-02-10T00:00:00.000Z',
    });

    const result = await s.service.purchase(
      auth(),
      LISTING,
      'promo-key-0040',
      { items, method: 'CREDIT' },
      CONTEXT,
      s.now,
    );
    expect(result).toMatchObject({
      redirectUrl: null,
      purchase: { status: 'PAID', method: 'CREDIT' },
    });
    expect(s.db.listingPromotion.rows).toHaveLength(2);
    expect(s.db.journalEntry.rows).toHaveLength(0);
    expect(s.db.promotionPurchase.rows[0]!.creditGrantId).toBe(s.db.storeCreditGrant.rows[0]!.id);
    expect((await s.service.options(auth(), LISTING, s.now)).credit!.available.amountMinor).toBe(
      credit - SHOWCASE_7 - URGENT_7,
    );
    // Finans ekranında listelenir ama gelir toplamına girmez.
    expect(await s.service.list('TR', { page: 0 })).toMatchObject({
      count: 1,
      sum: { amountMinor: 0 },
    });

    // Kalan kredi ikinci alıma yetmez; hiçbir şey yazılmaz.
    const again = await rejection(
      s.service.purchase(
        auth(),
        LISTING,
        'promo-key-0041',
        { items, method: 'CREDIT' },
        CONTEXT,
        s.now,
      ),
    );
    expect([again.getStatus(), again.key]).toEqual([409, 'listing.errors.creditInsufficient']);
    expect(s.db.promotionPurchase.rows).toHaveLength(1);

    // Sonraki ay kredi tazelenir.
    const next = new Date('2027-02-10T00:00:00Z');
    expect((await s.service.options(auth(), LISTING, next)).credit!.available.amountMinor).toBe(
      credit,
    );
    await s.service.purchase(
      auth(),
      LISTING,
      'promo-key-0042',
      { items, method: 'CREDIT' },
      CONTEXT,
      next,
    );
    expect(s.db.storeCreditGrant.rows).toHaveLength(2);
  });

  it('planın kategorisi dışında ve mağazası olmayan satıcıda kredi yok', async () => {
    const s = await withStore('epinDealer');
    expect((await s.service.options(auth(), LISTING, s.now)).credit).toBeNull();
    const error = await rejection(
      s.service.purchase(
        auth(),
        LISTING,
        'promo-key-0043',
        { items, method: 'CREDIT' },
        CONTEXT,
        s.now,
      ),
    );
    expect(error.key).toBe('listing.errors.creditInsufficient');
    const plain = await setup();
    expect((await plain.service.options(auth(), LISTING)).credit).toBeNull();
  });
});
