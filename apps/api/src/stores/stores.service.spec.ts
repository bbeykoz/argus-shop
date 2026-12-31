import { applyMarketOverrides, getMarketConfig } from '@argus/config';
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
import { addMonths } from './store-plan.js';
import { StoreSubscriptionsService } from './store-subscriptions.service.js';
import { StoresQueue } from './stores.queue.js';
import { StoresService } from './stores.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const SELLER = id(1);
const OTHER = id(2);
const STAFF = id(3);
const SECRETS = { TR: 'secret-tr-'.padEnd(40, 'x'), BG: 'secret-bg-'.padEnd(40, 'y') };
const BASE = { TR: 'http://tr.localhost:3000', BG: 'http://bg.localhost:3000' };
const CONTEXT = { locale: 'tr' as const, ip: '203.0.113.5' };
const META = { ip: '203.0.113.5', userAgent: 'test' };
const DAY = 86_400_000;
const gallery = getMarketConfig('TR').stores.plans.find((p) => p.code === 'gallery')!;
const MONTH_PRICE = gallery.periods.find((p) => p.months === 1)!.priceMinor;
const QUARTER_PRICE = gallery.periods.find((p) => p.months === 3)!.priceMinor;

const auth = (userId = SELLER): AuthUser => ({
  userId,
  publicId: encodeId('TR', userId),
  market: 'TR',
  sessionId: id(99),
});

async function setup(
  options: {
    business?: string | null;
    balance?: bigint;
    store?: boolean;
    subMerchant?: boolean;
  } = {},
) {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const db = dbs.TR;
  const dev = new DevPaymentProvider(SECRETS, BASE, () => new Date());
  const providers = new PaymentProviders({ TR: dev, BG: dev });
  const chargeDirect = vi.spyOn(dev, 'chargeDirect');
  const pii = { decrypt: (_m: string, v: string) => v.replace(/^enc:/, '') };
  const env = { APP_BASE_URL_TR: BASE.TR, APP_BASE_URL_BG: BASE.BG };
  const audit = { record: vi.fn(async () => undefined) };
  const notifications = { notifySafely: vi.fn(async () => undefined) };
  const storage = {
    createUpload: vi.fn(async (key: string) => ({ key, url: `https://s3/${key}` })),
    head: vi.fn(async () => ({ contentType: 'image/png', size: 1000 })),
    delete: vi.fn(async () => undefined),
    createDownload: vi.fn(async (key: string) => `https://cdn/${key}`),
  };
  const subscriptions = new StoreSubscriptionsService(
    databases,
    providers,
    pii as never,
    audit as never,
    notifications as never,
    env as never,
  );
  const stores = new StoresService(databases, storage as never, audit as never, subscriptions, {
    forSellers: async () => new Map(),
  } as never);
  const webhooks = new PaymentWebhooksService(databases, providers, {} as never, {} as never);
  await db.user.create({
    data: { id: SELLER, status: 'ACTIVE', emailEnc: 'enc:galeri@example.com' },
  });
  await db.user.create({ data: { id: OTHER, status: 'ACTIVE', emailEnc: 'enc:b@example.com' } });
  if (options.business !== null) {
    await db.businessProfile.create({
      data: { userId: SELLER, status: options.business ?? 'APPROVED' },
    });
  }
  if (options.store !== false && options.business !== null) {
    await db.store.create({ data: { userId: SELLER, slug: 'oto-yildiz', name: 'Oto Yıldız' } });
  }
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
  const complete = async (sessionRef: string, outcome: 'success' | 'failure') => {
    const purchase = await db.storePurchase.findUnique({ where: { sessionRef } });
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
  const types = () =>
    (notifications.notifySafely.mock.calls as unknown as [unknown, { type: string }][]).map(
      ([, input]) => input.type,
    );
  return {
    db,
    stores,
    subscriptions,
    storage,
    audit,
    notifications,
    chargeDirect,
    balance,
    complete,
    types,
  };
}

const priceOf = (plan: string, months: number) =>
  getMarketConfig('TR')
    .stores.plans.find((p) => p.code === plan)
    ?.periods.find((p) => p.months === months)?.priceMinor ?? 0;
const buy = (plan: string, months = 1) => ({
  plan,
  months,
  method: 'WALLET' as const,
  expectedPriceMinor: priceOf(plan, months),
});
const wallet = (months = 1) => buy('gallery', months);

afterEach(() => {
  applyMarketOverrides('TR', {});
});

describe('mağaza vitrini', () => {
  it('onaylı kurumsal satıcı vitrin açar; adres kuralları ve tekilliği denetlenir', async () => {
    const s = await setup({ store: false });
    const result = await s.stores.save(
      auth(),
      { slug: 'oto-yildiz', name: 'Oto Yıldız', about: 'Kadıköy', city: null },
      META,
    );
    expect(result).toMatchObject({
      businessStatus: 'APPROVED',
      store: { slug: 'oto-yildiz', name: 'Oto Yıldız', about: 'Kadıköy', logoUrl: null },
      subscriptions: [],
      quotas: [],
    });
    expect(s.audit.record).toHaveBeenCalledWith(
      expect.anything(),
      'TR',
      expect.objectContaining({
        action: 'store.updated',
        metadata: expect.objectContaining({ previousSlug: null }),
      }),
    );
    // Güncelleme: adres değişebilir.
    await s.stores.save(auth(), { slug: 'yildiz-oto', name: 'Yıldız Oto' }, META);
    expect(s.db.store.rows[0]).toMatchObject({ slug: 'yildiz-oto', about: null });

    expect(
      await rejection(s.stores.save(auth(), { slug: 'Admin', name: 'X Y' }, META)),
    ).toMatchObject({ key: 'profile.errors.storeSlugInvalid', status: 422 });
    await s.db.businessProfile.create({ data: { userId: OTHER, status: 'APPROVED' } });
    expect(
      await rejection(s.stores.save(auth(OTHER), { slug: 'yildiz-oto', name: 'Başka' }, META)),
    ).toMatchObject({ key: 'profile.errors.storeSlugTaken', status: 409 });
  });

  it('kurumsal başvurusu onaylı olmayan vitrin açamaz', async () => {
    const s = await setup({ business: 'PENDING', store: false });
    expect(
      await rejection(s.stores.save(auth(), { slug: 'oto-yildiz', name: 'Oto' }, META)),
    ).toMatchObject({ key: 'profile.errors.storeBusinessRequired', status: 403 });
    expect((await s.stores.mine(auth())).businessStatus).toBe('PENDING');
  });

  it('logo yükleme: imzalı adres, anahtar öneki, eski görsel silinir', async () => {
    const s = await setup();
    const upload = await s.stores.createImageUpload(auth(), 'logo', 'image/png', 1000);
    expect(upload.key).toMatch(new RegExp(`^stores/tr/${SELLER}/logo-[0-9a-f-]+\\.png$`));
    expect(
      await rejection(s.stores.createImageUpload(auth(), 'logo', 'image/png', 50_000_000)),
    ).toMatchObject({ key: 'profile.errors.invalidAvatar' });
    expect(await rejection(s.stores.setImage(auth(), 'cover', upload.key, META))).toMatchObject({
      key: 'profile.errors.avatarMissing',
    });

    const result = await s.stores.setImage(auth(), 'logo', upload.key, META);
    expect(result.store?.logoUrl).toBe(`https://cdn/${upload.key}`);
    const second = await s.stores.createImageUpload(auth(), 'logo', 'image/webp', 1000);
    await s.stores.setImage(auth(), 'logo', second.key, META);
    expect(s.storage.delete).toHaveBeenCalledWith(upload.key);
    await s.stores.setImage(auth(), 'logo', null, META);
    expect(s.db.store.rows[0]!.logoKey).toBeNull();

    s.storage.head.mockResolvedValueOnce(null as never);
    const third = await s.stores.createImageUpload(auth(), 'cover', 'image/png', 1000);
    expect(await rejection(s.stores.setImage(auth(), 'cover', third.key, META))).toMatchObject({
      key: 'profile.errors.avatarMissing',
    });

    const none = await setup({ store: false });
    expect(
      await rejection(none.stores.createImageUpload(auth(), 'logo', 'image/png', 10)),
    ).toMatchObject({ key: 'profile.errors.storeRequired', status: 409 });
  });

  it('herkese açık sayfa yalnızca etkin abonelikte ve görünür satıcıda', async () => {
    const s = await setup({ balance: 1_000_000n });
    expect(await rejection(s.stores.publicStore('TR', 'oto-yildiz'))).toMatchObject({
      status: 404,
    });
    await s.subscriptions.purchase(auth(), 'store-key-0001', wallet(), CONTEXT);
    expect(await s.stores.publicStore('TR', 'oto-yildiz')).toMatchObject({
      slug: 'oto-yildiz',
      name: 'Oto Yıldız',
      sellerId: encodeId('TR', SELLER),
      plans: ['gallery'],
      categories: ['vehicles'],
      awayUntil: null,
    });
    // Tatildeki mağaza açık kalır, dönüş anını gösterir (ADR-0136).
    const awayUntil = new Date(Date.now() + 3 * DAY);
    s.db.user.rows.find((u) => u.id === SELLER)!.awayUntil = awayUntil;
    expect(await s.stores.publicStore('TR', 'oto-yildiz')).toMatchObject({
      awayUntil: awayUntil.toISOString(),
    });
    expect(await rejection(s.stores.publicStore('TR', 'Bad Slug'))).toMatchObject({ status: 404 });
    expect(
      await rejection(s.stores.publicStore('TR', 'oto-yildiz', addMonths(new Date(), 2))),
    ).toMatchObject({ status: 404 });
    s.db.user.rows.find((u) => u.id === SELLER)!.status = 'SUSPENDED';
    expect(await rejection(s.stores.publicStore('TR', 'oto-yildiz'))).toMatchObject({
      status: 404,
    });
  });
});

describe('abonelik satın alma', () => {
  it('cüzdan: bakiyeden düşer, gelir hesabına yazılır; ikinci alım bitişten uzatır', async () => {
    const s = await setup({ balance: 10_000_000n });
    const now = new Date('2027-01-31T09:00:00Z');
    const first = await s.subscriptions.purchase(auth(), 'store-key-0001', wallet(), CONTEXT, now);
    expect(first).toMatchObject({
      redirectUrl: null,
      purchase: { status: 'PAID', plan: 'gallery', months: 1, method: 'WALLET', renewal: false },
    });
    expect(await s.balance()).toBe(10_000_000n - BigInt(MONTH_PRICE));
    expect(await s.balance(account.subscriptionRevenue)).toBe(BigInt(MONTH_PRICE));
    expect(s.db.storeSubscription.rows[0]).toMatchObject({
      plan: 'gallery',
      startsAt: now,
      endsAt: new Date('2027-02-28T09:00:00Z'),
      renewMonths: 1,
      autoRenew: false,
    });

    // Aynı anahtar ikinci kez ödemez.
    await s.subscriptions.purchase(auth(), 'store-key-0001', wallet(), CONTEXT, now);
    expect(s.db.storePurchase.rows).toHaveLength(1);

    await s.subscriptions.purchase(auth(), 'store-key-0002', wallet(3), CONTEXT, now);
    expect(s.db.storeSubscription.rows).toHaveLength(1);
    expect(s.db.storeSubscription.rows[0]).toMatchObject({
      startsAt: now,
      endsAt: new Date('2027-05-28T09:00:00Z'),
      renewMonths: 3,
    });

    const overview = await s.subscriptions.overview(auth(), now);
    expect(overview.subscriptions).toEqual([
      expect.objectContaining({
        plan: 'gallery',
        active: true,
        renewalPrice: { amountMinor: QUARTER_PRICE, currency: 'TRY' },
      }),
    ]);
    expect(overview.purchases).toHaveLength(2);
    expect(overview.plans.map((p) => p.code)).toEqual([
      'gallery',
      'realEstateOffice',
      'epinDealer',
      'retail',
    ]);
    expect(overview.plans[0]).toMatchObject({
      monthlyCredit: { amountMinor: gallery.monthlyCreditMinor, currency: 'TRY' },
      seats: gallery.seats,
    });
    // Bu ayın doping kredisi (ADR-0058): harcanmadıysa tamamı.
    expect(overview.credits).toEqual([
      {
        plan: 'gallery',
        amount: { amountMinor: gallery.monthlyCreditMinor, currency: 'TRY' },
        available: { amountMinor: gallery.monthlyCreditMinor, currency: 'TRY' },
        renewsAt: '2027-02-28T09:00:00.000Z',
      },
    ]);
  });

  it('perakende: giyim ve kozmetik satıcısı mağaza açar', async () => {
    const s = await setup({ balance: 10_000_000n });
    await s.subscriptions.purchase(auth(), 'store-key-0001', buy('retail'), CONTEXT);
    expect(await s.balance()).toBe(10_000_000n - 99_900n);
    expect(await s.stores.publicStore('TR', 'oto-yildiz')).toMatchObject({
      plans: ['retail'],
      categories: ['fashion', 'secondHand', 'cosmetics', 'supermarket'],
    });
  });

  it('fiyat: sayfa açıkken panelden değişen fiyat onaysız çekilmez', async () => {
    const s = await setup({ balance: 10_000_000n });
    const seen = buy('retail');
    applyMarketOverrides('TR', {
      stores: { plans: [{ code: 'retail', periods: [{ months: 1, priceMinor: 149_900 }] }] },
    });
    expect(
      await rejection(s.subscriptions.purchase(auth(), 'store-key-0001', seen, CONTEXT)),
    ).toMatchObject({ key: 'profile.errors.storePlanPriceChanged', status: 409 });
    expect(await s.balance()).toBe(10_000_000n);
    await s.subscriptions.purchase(auth(), 'store-key-0002', buy('retail'), CONTEXT);
    expect(await s.balance()).toBe(10_000_000n - 149_900n);
  });

  it('satışta olmayan paket listede ve alımda yok; abonesi yenilenir', async () => {
    const s = await setup({ balance: 10_000_000n });
    const now = new Date('2027-01-10T09:00:00Z');
    await s.subscriptions.purchase(auth(), 'store-key-0001', buy('retail'), CONTEXT, now);
    await s.subscriptions.setAutoRenew(auth(), 'retail', true, now);
    applyMarketOverrides('TR', { stores: { plans: [{ code: 'retail', onSale: false }] } });
    const overview = await s.subscriptions.overview(auth(), now);
    expect(overview.plans.map((p) => p.code)).not.toContain('retail');
    expect(
      await rejection(
        s.subscriptions.purchase(auth(), 'store-key-0002', buy('retail'), CONTEXT, now),
      ),
    ).toMatchObject({ key: 'profile.errors.storePlanUnavailable' });
    const run = await s.subscriptions.runRenewals('TR', new Date('2027-02-10T00:00:00Z'));
    expect(run.renewed).toBe(1);
  });

  it('cüzdan: bakiye yetmezse veya alt üye işyeri yoksa 409, alım yazılmaz', async () => {
    const s = await setup({ balance: 100n });
    expect(
      await rejection(s.subscriptions.purchase(auth(), 'store-key-0001', wallet(), CONTEXT)),
    ).toMatchObject({ key: 'payment.errors.insufficientBalance', status: 409 });
    const none = await setup({ subMerchant: false });
    expect(
      await rejection(none.subscriptions.purchase(auth(), 'store-key-0001', wallet(), CONTEXT)),
    ).toMatchObject({ key: 'payment.errors.insufficientBalance' });
    expect(s.db.storePurchase.rows).toHaveLength(0);
  });

  it('kurallar: anahtar, vitrin, kurumsal onay, plan ve dönem', async () => {
    const s = await setup({ balance: 10_000_000n });
    expect(
      await rejection(s.subscriptions.purchase(auth(), undefined, wallet(), CONTEXT)),
    ).toMatchObject({ key: 'payment.errors.idempotencyKeyRequired', status: 400 });
    expect(
      await rejection(
        s.subscriptions.purchase(auth(), 'store-key-0001', { ...wallet(), plan: 'yok' }, CONTEXT),
      ),
    ).toMatchObject({ key: 'profile.errors.storePlanUnavailable', status: 422 });
    expect(
      await rejection(s.subscriptions.purchase(auth(), 'store-key-0002', wallet(5), CONTEXT)),
    ).toMatchObject({ key: 'profile.errors.storePlanUnavailable' });
    const noStore = await setup({ store: false });
    expect(
      await rejection(noStore.subscriptions.purchase(auth(), 'store-key-0001', wallet(), CONTEXT)),
    ).toMatchObject({ key: 'profile.errors.storeRequired', status: 409 });
    const pending = await setup();
    pending.db.businessProfile.rows[0]!.status = 'REJECTED';
    expect(
      await rejection(pending.subscriptions.purchase(auth(), 'store-key-0001', wallet(), CONTEXT)),
    ).toMatchObject({ key: 'profile.errors.storeBusinessRequired', status: 403 });
  });

  it('kart: emanetsiz oturum; başarı bildirimi kesinleştirir, ret alımı düşürür', async () => {
    const s = await setup();
    const result = await s.subscriptions.purchase(
      auth(),
      'store-key-0001',
      { ...buy('gallery', 1), method: 'CARD' },
      CONTEXT,
    );
    expect(result.purchase.status).toBe('PENDING');
    expect(result.redirectUrl).toContain('/dev-payment/');
    expect(s.chargeDirect).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: { amountMinor: MONTH_PRICE, currency: 'TRY' },
        description: 'Oto Yıldız',
        buyer: expect.objectContaining({ email: 'galeri@example.com' }),
        returnUrl: `${BASE.TR}/tr/hesabim/magaza`,
      }),
    );
    const sessionRef = s.db.storePurchase.rows[0]!.sessionRef as string;
    await s.complete(sessionRef, 'success');
    expect(s.db.storePurchase.rows[0]).toMatchObject({ status: 'PAID' });
    expect(s.db.storeSubscription.rows).toHaveLength(1);
    expect(await s.balance(account.subscriptionRevenue)).toBe(BigInt(MONTH_PRICE));
    expect(await s.balance(account.buyerPayments)).toBe(-BigInt(MONTH_PRICE));
    // Tekrar bildirim etkisiz.
    await s.complete(sessionRef, 'success');
    expect(await s.balance(account.subscriptionRevenue)).toBe(BigInt(MONTH_PRICE));
    // Mutabakat: kartla ödenen abonelik kuruluşta tahsilattır.
    const records = await localSettlementRecords(
      s.db as never,
      new Date(Date.now() - DAY),
      new Date(Date.now() + DAY),
    );
    expect(records).toEqual([
      expect.objectContaining({ entity: 'charge', amountMinor: MONTH_PRICE }),
    ]);

    const failed = await s.subscriptions.purchase(
      auth(),
      'store-key-0002',
      { ...buy('gallery', 3), method: 'CARD' },
      CONTEXT,
    );
    const ref = s.db.storePurchase.rows.find((r) => r.id !== s.db.storePurchase.rows[0]!.id)!
      .sessionRef as string;
    await s.complete(ref, 'failure');
    expect(failed.purchase.status).toBe('PENDING');
    expect(s.db.storePurchase.rows.find((r) => r.sessionRef === ref)).toMatchObject({
      status: 'FAILED',
    });
  });

  it('otomatik yenileme tercihi yalnızca etkin abonelikte', async () => {
    const s = await setup({ balance: 10_000_000n });
    expect(await rejection(s.subscriptions.setAutoRenew(auth(), 'gallery', true))).toMatchObject({
      status: 404,
    });
    await s.subscriptions.purchase(auth(), 'store-key-0001', wallet(), CONTEXT);
    s.db.storeSubscription.rows[0]!.renewalFailedAt = new Date();
    const view = await s.subscriptions.setAutoRenew(auth(), 'gallery', true);
    expect(view).toMatchObject({ autoRenew: true, renewalFailed: false });
  });
});

describe('zamanlanmış yenileme işi', () => {
  async function subscribed(balance: bigint, autoRenew: boolean) {
    const s = await setup({ balance });
    const start = new Date('2027-01-01T00:00:00Z');
    await s.subscriptions.purchase(auth(), 'store-key-0001', wallet(), CONTEXT, start);
    s.db.storeSubscription.rows[0]!.autoRenew = autoRenew;
    return { ...s, endsAt: new Date('2027-02-01T00:00:00Z') };
  }

  it('hatırlatma bir kez; otomatik yenileme cüzdandan; bitişten uzar', async () => {
    const s = await subscribed(BigInt(MONTH_PRICE) * 3n, true);
    const reminder = new Date(s.endsAt.getTime() - 6 * DAY);
    expect(await s.subscriptions.runRenewals('TR', reminder)).toEqual({
      reminded: 1,
      renewed: 0,
      failed: 0,
      expired: 0,
    });
    expect(s.notifications.notifySafely).toHaveBeenLastCalledWith(
      { market: 'TR', userId: SELLER },
      {
        type: 'storeExpiring',
        data: {
          plan: 'gallery',
          days: 6,
          renew: 'auto',
          amount: { amountMinor: MONTH_PRICE, currency: 'TRY' },
        },
      },
    );
    expect((await s.subscriptions.runRenewals('TR', reminder)).reminded).toBe(0);

    const lead = new Date(s.endsAt.getTime() - 12 * 3600_000);
    expect(await s.subscriptions.runRenewals('TR', lead)).toMatchObject({ renewed: 1 });
    expect(s.db.storeSubscription.rows[0]).toMatchObject({
      endsAt: new Date('2027-03-01T00:00:00Z'),
      reminderSentAt: null,
    });
    expect(s.db.storePurchase.rows.at(-1)).toMatchObject({ renewal: true, status: 'PAID' });
    expect(s.types()).toContain('storeRenewed');
    // Yenilenmiş abonelik aynı turda tekrar yenilenmez.
    expect((await s.subscriptions.runRenewals('TR', lead)).renewed).toBe(0);
  });

  it('bakiye yetmezse bir kez bildirim, bitişe kadar yeniden dener; sonra bitiş bildirimi', async () => {
    const s = await subscribed(BigInt(MONTH_PRICE), true);
    const lead = new Date(s.endsAt.getTime() - 20 * 3600_000);
    expect(await s.subscriptions.runRenewals('TR', lead)).toMatchObject({ failed: 1 });
    expect(s.notifications.notifySafely).toHaveBeenCalledWith(
      { market: 'TR', userId: SELLER },
      {
        type: 'storeRenewalFailed',
        data: {
          plan: 'gallery',
          reason: 'insufficientBalance',
          days: 1,
          amount: { amountMinor: MONTH_PRICE, currency: 'TRY' },
        },
      },
    );
    await s.subscriptions.runRenewals('TR', new Date(lead.getTime() + 3600_000));
    expect(s.types().filter((t) => t === 'storeRenewalFailed')).toHaveLength(1);

    const after = new Date(s.endsAt.getTime() + 3600_000);
    expect(await s.subscriptions.runRenewals('TR', after)).toMatchObject({ expired: 1 });
    expect(s.types()).toContain('storeExpired');
    expect((await s.subscriptions.runRenewals('TR', after)).expired).toBe(0);
  });

  it('yenileme kapalıysa hatırlatma "manual"; plan dönemi kaldırılmışsa yenileme hatası', async () => {
    const s = await subscribed(BigInt(MONTH_PRICE) * 3n, false);
    await s.subscriptions.runRenewals('TR', new Date(s.endsAt.getTime() - 2 * DAY));
    expect(s.notifications.notifySafely).toHaveBeenLastCalledWith(
      expect.anything(),
      expect.objectContaining({ data: expect.objectContaining({ renew: 'manual' }) }),
    );

    const removed = await subscribed(BigInt(MONTH_PRICE) * 3n, true);
    removed.db.storeSubscription.rows[0]!.renewMonths = 5;
    await removed.subscriptions.runRenewals('TR', new Date(removed.endsAt.getTime() - 3600_000));
    expect(removed.notifications.notifySafely).toHaveBeenCalledWith(expect.anything(), {
      type: 'storeRenewalFailed',
      data: { plan: 'gallery', reason: 'planUnavailable', days: 1 },
    });
  });

  it('kuyruk işi marketin yenileme turunu çalıştırır', async () => {
    const s = await subscribed(BigInt(MONTH_PRICE), false);
    const queue = new StoresQueue(
      { JOBS_WORKER_ENABLED: false } as never,
      s.subscriptions,
      { digest: vi.fn().mockResolvedValue(2) } as never,
      { refresh: vi.fn().mockResolvedValue(4) } as never,
    );
    await queue.onApplicationBootstrap();
    expect(
      await queue.handle(
        { name: 'renewals', data: { market: 'TR' } },
        new Date(s.endsAt.getTime() - DAY),
      ),
    ).toMatchObject({ reminded: 1 });
    expect(await queue.handle({ name: 'follow-digest', data: { market: 'TR' } })).toBe(2);
    expect(await queue.handle({ name: 'shelves', data: { market: 'TR' } })).toBe(4);
    await expect(queue.handle({ name: 'other', data: { market: 'TR' } })).rejects.toThrow(
      /Bilinmeyen/,
    );
    await expect(queue.handle({ name: 'renewals', data: {} })).rejects.toThrow(/Bilinmeyen/);
  });
});

describe('finans ekranı', () => {
  it('liste, satışlar, gerekçeli uzatma ve iptal; denetim kaydı', async () => {
    const s = await setup({ balance: 10_000_000n });
    const now = new Date('2027-01-10T00:00:00Z');
    await s.subscriptions.purchase(auth(), 'store-key-0001', wallet(), CONTEXT, now);
    const staff = auth(STAFF);

    const active = await s.subscriptions.list('TR', { state: 'active', page: 0 }, now);
    expect(active).toMatchObject({
      count: 1,
      hasMore: false,
      items: [
        {
          plan: 'gallery',
          active: true,
          sellerId: encodeId('TR', SELLER),
          store: { slug: 'oto-yildiz', name: 'Oto Yıldız' },
          cancelledAt: null,
        },
      ],
    });
    const publicId = active.items[0]!.id;
    expect((await s.subscriptions.list('TR', { state: 'ended', page: 0 }, now)).count).toBe(0);

    const sales = await s.subscriptions.purchases('TR', { period: '2027-01', page: 0 });
    expect(sales).toMatchObject({
      count: 1,
      sum: { amountMinor: MONTH_PRICE, currency: 'TRY' },
      items: [{ plan: 'gallery', sellerId: encodeId('TR', SELLER) }],
    });
    expect((await s.subscriptions.purchases('TR', { period: '2026-12', page: 0 })).count).toBe(0);
    expect((await s.subscriptions.purchases('TR', { status: 'FAILED', page: 0 })).count).toBe(0);

    const extended = await s.subscriptions.extend(
      'TR',
      publicId,
      7,
      'Kesinti telafisi',
      staff,
      META,
      now,
    );
    expect(extended.endsAt).toBe('2027-02-17T00:00:00.000Z');
    expect(s.audit.record).toHaveBeenCalledWith(
      expect.anything(),
      'TR',
      expect.objectContaining({
        action: 'finance.store_subscription_extended',
        actorId: STAFF,
        targetId: SELLER,
        metadata: expect.objectContaining({ days: 7, note: 'Kesinti telafisi' }),
      }),
    );

    await s.subscriptions.cancel('TR', publicId, 'Sahte belge tespiti', staff, META, now);
    expect(s.db.storeSubscription.rows[0]).toMatchObject({
      endsAt: now,
      cancelledAt: now,
      autoRenew: false,
    });
    expect(
      await rejection(s.subscriptions.cancel('TR', publicId, 'Tekrar iptal', staff, META, now)),
    ).toMatchObject({ key: 'profile.errors.storeSubscriptionNotActive', status: 409 });
    expect((await s.subscriptions.list('TR', { state: 'ended', page: 0 }, now)).count).toBe(1);

    // Biten aboneliği uzatma şimdiden başlar ve iptali kaldırır.
    const later = new Date('2027-01-20T00:00:00Z');
    const revived = await s.subscriptions.extend(
      'TR',
      publicId,
      3,
      'Yeniden açıldı',
      staff,
      META,
      later,
    );
    expect(revived.endsAt).toBe('2027-01-23T00:00:00.000Z');
    expect(s.db.storeSubscription.rows[0]!.cancelledAt).toBeNull();

    expect(
      await rejection(s.subscriptions.extend('BG', publicId, 3, 'Başka market', staff, META)),
    ).toMatchObject({ status: 404 });
    expect(
      await rejection(s.subscriptions.cancel('TR', 'tr_bozuk', 'Geçersiz kimlik', staff, META)),
    ).toMatchObject({ status: 404 });
  });
});
