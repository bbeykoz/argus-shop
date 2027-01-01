import { encodeId } from '@argus/types';
import { memoryRouter } from '../../test/memory-db.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { CatalogService } from '../catalog/catalog.service.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { CouponsService } from '../coupons/coupons.service.js';
import type { MultiBuyService } from '../multi-buy/multi-buy.service.js';
import type { DatabaseRouter } from '../infra/database-router.js';
import { account, ledger } from '../ledger/ledger.js';
import type { NotificationsService } from '../notifications/notifications.service.js';
import { DevPaymentProvider } from '../payments/dev-payment.provider.js';
import { PaymentProviders } from '../payments/payment.provider.js';
import { PaymentWebhooksService } from '../payments/payment-webhooks.service.js';
import { FeesService } from '../payments/fees.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { AccountTransferService } from '../digital/account-transfer.service.js';
import { DigitalCrypto } from '../digital/digital-crypto.service.js';
import { DigitalDeliveryService } from '../digital/digital-delivery.service.js';
import { MediationService } from '../digital/mediation.service.js';
import { OrderChatService } from '../digital/order-chat.service.js';
import { AuditService } from '../audit/audit.service.js';
import { MessagingFraudService } from '../messaging/messaging-fraud.service.js';
import { PhishingBlocklist } from '../phishing/phishing-blocklist.service.js';
import { CarrierProviders } from '../shipping/carrier.provider.js';
import { DevCarrierProvider } from '../shipping/dev-carrier.provider.js';
import { ShippingWebhooksService } from '../shipping/shipping-webhooks.service.js';
import { ShippingService } from '../shipping/shipping.service.js';
import { testEnv } from '../test-env.js';
import { OrderNotifier } from './order-notifier.service.js';
import type { DisputeDecisionsService } from '../disputes/dispute-decisions.service.js';
import type { DisputesService } from '../disputes/disputes.service.js';
import { OrderTimersService } from './order-timers.service.js';
import { OrderTransitions } from './order-transitions.service.js';
import { orderActions } from './order-view.js';
import type { RiskResult } from '../risk/risk-signals.js';
import type { RiskService } from '../risk/risk.service.js';
import { OrdersService } from './orders.service.js';
import type { StorageService } from '../storage/storage.service.js';
import { StandingService } from '../penalties/standing.service.js';

const id = (n: number) => `0193a5b2-7c1e-7f00-8a00-${String(n).padStart(12, '0')}`;
const SELLER = id(1);
const BUYER = id(2);
const OTHER = id(3);
const SUPPORT = id(4);
const SUPPORT_2 = id(5);
const LISTING = id(10);
const PLACE = id(20);
const SECRETS = { TR: 'secret-tr-'.padEnd(40, 'x'), BG: 'secret-bg-'.padEnd(40, 'y') };
const BASE = { TR: 'http://tr.localhost:3000', BG: 'http://bg.localhost:3000' };
const META = { ip: '127.0.0.1', userAgent: 'vitest' };
const DAY = 86_400_000;

const auth = (userId: string, market: 'TR' | 'BG' = 'TR'): AuthUser => ({
  userId,
  publicId: encodeId(market, userId),
  market,
  sessionId: id(99),
});

/** Market başına örnek veri: BG'de EUR, Sofya ve kapıda ödeme. */
const SAMPLE = {
  TR: { currency: 'TRY', place: '34-kadikoy', locale: 'tr', carrier: 'yurtici' },
  BG: { currency: 'EUR', place: 'SOF46', locale: 'bg', carrier: 'econt' },
} as const;

const ADDRESS = {
  kind: 'ADDRESS' as const,
  fullName: 'Ali Veli',
  phone: '0532 123 45 67',
  placeId: PLACE,
  neighborhood: 'Moda',
  line: 'Bahariye Cad. No: 5 D: 3',
  postalCode: '34710',
};

async function setup(options: { env?: Record<string, string>; market?: 'TR' | 'BG' } = {}) {
  const M = options.market ?? 'TR';
  const sample = SAMPLE[M];
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const env = testEnv(options.env);
  const pii = new PiiCrypto(env);
  const devPay = new DevPaymentProvider(SECRETS, BASE);
  const payProviders = new PaymentProviders({ TR: devPay, BG: devPay });
  const commandsQueue = { enqueue: vi.fn(async () => undefined) };
  const notifications = {
    notifySafely: vi.fn<NotificationsService['notifySafely']>(async () => undefined),
  };
  const notifier = new OrderNotifier(notifications as never);
  const transitions = new OrderTransitions(databases, commandsQueue as never, notifier);
  const payments = new PaymentsService(databases, payProviders, pii);
  const payWebhooks = new PaymentWebhooksService(
    databases,
    payProviders,
    transitions,
    commandsQueue as never,
  );
  const catalog = { categoryKeys: vi.fn(async () => ['fashion']) } as unknown as CatalogService;
  const audit = new AuditService(pii);
  const fees = new FeesService(databases, audit);
  // Skor bellek veritabanında hesaplanmaz (oturum geçmişi yok): sonuç teste göre verilir.
  const risk = {
    result: { score: 0, signals: [], review: false } as RiskResult,
    assessOrder: vi.fn(async () => risk.result),
    record: vi.fn(async () => undefined),
  };
  const multiBuys = {
    running: vi.fn(async (): Promise<unknown[]> => []),
    progressViews: vi.fn(async () => []),
  };
  const orders = new OrdersService(
    env,
    databases,
    catalog,
    payments,
    transitions,
    pii,
    notifier,
    fees,
    risk as unknown as RiskService,
    { publicUrl: (key: string) => `http://media.test/${key}` } as unknown as StorageService,
    // Kuponlar gerçek veritabanında denenir (coupons.int-spec).
    {} as unknown as CouponsService,
    multiBuys as unknown as MultiBuyService,
  );
  const devCargo = new DevCarrierProvider(SECRETS);
  const carriers = new CarrierProviders({ TR: devCargo, BG: devCargo });
  // Uyuşmazlık (tarama, iade takibi) bellek veritabanında yok: entegrasyon testinde (disputes.int-spec).
  const disputes = {
    sweep: vi.fn(() =>
      Promise.resolve({
        accepted: 0,
        returnsExpired: 0,
        inspectionsExpired: 0,
        returnsLost: 0,
        returnReminders: 0,
      }),
    ),
  } as unknown as DisputesService;
  const shipping = new ShippingService(databases, carriers, orders, transitions, pii, disputes);
  const cargoWebhooks = new ShippingWebhooksService(databases, carriers, shipping);
  const decisions = {
    sweep: vi.fn(() => Promise.resolve(0)),
  } as unknown as DisputeDecisionsService;
  const standing = new StandingService(databases, audit, {
    notifySafely: vi.fn(async () => undefined),
  } as unknown as NotificationsService);
  const timers = new OrderTimersService(
    env,
    databases,
    transitions,
    shipping,
    notifier,
    disputes,
    decisions,
    standing,
  );
  /** Depolama taklidi: yüklenmiş sayılan nesneler `objects` içinde. */
  const objects = new Map<string, { contentType: string; size: number }>();
  const storage = {
    createUpload: vi.fn(async (key: string, contentType: string, size: number) => ({
      key,
      uploadUrl: `http://s3/${key}`,
      headers: { 'Content-Type': contentType, 'Content-Length': String(size) },
      expiresIn: 600,
    })),
    head: vi.fn(async (key: string) => objects.get(key)),
    createDownload: vi.fn(async (key: string) => `http://s3/signed/${key}`),
  };
  const realtime = { toUser: vi.fn() };
  const chat = new OrderChatService(
    databases,
    new MessagingFraudService(databases, audit, standing, new PhishingBlocklist(databases), env),
    realtime as never,
    notifier,
  );
  const crypto = new DigitalCrypto(env);
  const accounts = new AccountTransferService(
    databases,
    orders,
    transitions,
    crypto,
    notifier,
    chat,
  );
  const mediation = new MediationService(databases, transitions, crypto, chat, audit);
  const delivery = new DigitalDeliveryService(
    databases,
    orders,
    catalog,
    transitions,
    storage as never,
    pii,
  );

  const db = dbs[M];
  for (const [userId, email] of [
    [SELLER, 'satici@example.com'],
    [BUYER, 'alici@example.com'],
    [OTHER, 'diger@example.com'],
    [SUPPORT, 'destek@example.com'],
    [SUPPORT_2, 'destek2@example.com'],
  ] as const) {
    await db.user.create({
      data: { id: userId, emailEnc: pii.encrypt(M, email), emailHash: email } as never,
    });
  }
  await db.subMerchant.create({
    data: { userId: SELLER, provider: 'dev', providerRef: 'dev-sm-1', status: 'ACTIVE' },
  });
  await db.place.create({
    data: { id: PLACE, code: sample.place, level: 2, name: 'Kadıköy', nameLatin: 'Kadikoy' },
  });
  await db.listing.create({
    data: {
      id: LISTING,
      sellerId: SELLER,
      categoryId: id(30),
      status: 'ACTIVE',
      title: 'Siyah deri bot',
      description: 'Az kullanılmış siyah deri bot, 42 numara.',
      originalLocale: 'tr',
      priceMinor: 250_000n,
      currency: sample.currency,
      delivery: ['SHIPPING', 'PICKUP'],
      safePayment: true,
      parcelSize: 'M',
      expiresAt: new Date(Date.now() + 30 * DAY),
    } as never,
  });

  const create = (
    key = 'key-00000001',
    body: Record<string, unknown> = {
      listingId: LISTING,
      fulfillment: 'SHIPPING',
      address: ADDRESS,
    },
    who = BUYER,
  ) => orders.create(auth(who, M), sample.locale, META, key, body as never);

  /** Ödeme sayfasında "öde": imzalı kuruluş bildirimi. */
  const pay = async (orderId: string) => {
    const payment = await db.payment.findFirstOrThrow({ where: { orderId } });
    const signed = devPay.simulate(
      {
        sessionRef: payment.sessionRef as string,
        market: M,
        paymentId: payment.id as string,
        amountMinor: Number(payment.amountMinor),
        currency: sample.currency,
        returnUrl: '',
      },
      'success',
    );
    await payWebhooks.handle(M, 'dev', signed.headers, signed.rawBody);
  };

  /** Kargo firmasının bildirimi. */
  const cargo = (
    trackingNumber: string,
    status: 'ACCEPTED' | 'IN_TRANSIT' | 'DELIVERED' | 'RETURNED',
  ) => {
    const signed = devCargo.simulate({
      market: M,
      carrier: sample.carrier,
      trackingNumber,
      status,
    });
    return cargoWebhooks.handle(M, 'dev', signed.headers, signed.rawBody);
  };

  const listing = () => db.listing.findUniqueOrThrow({ where: { id: LISTING } });
  const order = (orderId: string) => db.order.findUniqueOrThrow({ where: { id: orderId } });
  const uuid = (publicId: string) => publicId.slice(3);

  return {
    db,
    pii,
    orders,
    shipping,
    timers,
    delivery,
    accounts,
    mediation,
    realtime,
    fees,
    objects,
    catalog,
    create,
    pay,
    cargo,
    listing,
    order,
    uuid,
    commandsQueue,
    notifications,
    risk,
    /** Gönderilen bildirimler: [tür, alıcı]. */
    sent: () => notifications.notifySafely.mock.calls.map(([r, i]) => [i.type, r.userId]),
    as: (userId: string) => auth(userId, M),
  };
}

describe('sipariş açma (Hemen Al)', () => {
  it('ilanı rezerve eder, tutarı ve ödeme sayfasını döner', async () => {
    const t = await setup();
    const result = await t.create();
    expect(result.checkout?.redirectUrl).toMatch(/^http:\/\/tr\.localhost:3000\/tr\/dev-payment\//);
    expect(result.order).toMatchObject({
      status: 'PENDING_PAYMENT',
      role: 'buyer',
      fulfillment: 'SHIPPING',
      actions: ['pay', 'abandon'],
    });
    // Kargo M sınıfı (119,90 ₺) alıcıdan; komisyon %5.
    expect(result.order.amounts).toMatchObject({
      item: { amountMinor: 250_000 },
      shipping: { amountMinor: 11_990 },
      buyerTotal: { amountMinor: 261_990 },
      sellerCommission: { amountMinor: 12_500 },
      sellerNet: { amountMinor: 237_500 },
    });
    expect((await t.listing()).status).toBe('RESERVED');
    const row = await t.order(t.uuid(result.order.id));
    expect(row.parcelSize).toBe('M');
    // Adres şifreli; telefon E.164.
    expect(row.deliveryAddressEnc).not.toContain('Bahariye');
    expect(JSON.parse(t.pii.decrypt('TR', row.deliveryAddressEnc as string))).toMatchObject({
      phone: '+905321234567',
      placeCode: '34-kadikoy',
    });
  });

  it('aynı anahtar tek sipariş; başka gövdeyle 422', async () => {
    const t = await setup();
    const first = await t.create();
    const again = await t.create();
    expect(again.order.id).toBe(first.order.id);
    expect(await t.db.order.count()).toBe(1);
    await expect(
      t.create('key-00000001', { listingId: LISTING, fulfillment: 'PICKUP' }),
    ).rejects.toMatchObject({ key: 'payment.errors.idempotencyMismatch' });
  });

  it('rezerve ilanı ikinci alıcı alamaz', async () => {
    const t = await setup();
    await t.create();
    await expect(
      t.create('key-00000002', { listingId: LISTING, fulfillment: 'PICKUP' }, OTHER),
    ).rejects.toMatchObject({ key: 'payment.errors.listingUnavailable' });
  });

  it.each([
    ['anahtar yok', () => ({ key: '' }), 'payment.errors.idempotencyKeyRequired'],
    ['kendi ilanı', () => ({ who: SELLER }), 'payment.errors.ownListing'],
    [
      'teslim şekli yok',
      () => ({ body: { listingId: LISTING, fulfillment: 'SHIPPING' } }),
      'common.errors.validation',
    ],
    [
      'posta kodu biçimi',
      () => ({
        body: {
          listingId: LISTING,
          fulfillment: 'SHIPPING',
          address: { ...ADDRESS, postalCode: '123' },
        },
      }),
      'common.errors.validation',
    ],
    [
      'TR marketinde teslim noktası yok',
      () => ({
        body: {
          listingId: LISTING,
          fulfillment: 'SHIPPING',
          address: {
            kind: 'POINT',
            fullName: 'Ali Veli',
            phone: '05321234567',
            carrier: 'yurtici',
            pointCode: 'IST-01',
          },
        },
      }),
      'common.errors.validation',
    ],
  ])('reddedilir: %s', async (_name, input, key) => {
    const t = await setup();
    const {
      key: k,
      body,
      who,
    } = input() as {
      key?: string;
      body?: Record<string, unknown>;
      who?: string;
    };
    await expect(t.create(k ?? 'key-00000003', body, who)).rejects.toMatchObject({ key });
    expect((await t.listing()).status).toBe('ACTIVE');
  });

  it('güvenli ödeme kapalı markette sipariş yok', async () => {
    const t = await setup({ env: { PAYMENTS_ENABLED_TR: 'false' } });
    await expect(t.create()).rejects.toMatchObject({ key: 'payment.errors.disabled' });
  });

  it('kabul edilen teklifin tutarıyla, teklif bir kez kullanılır', async () => {
    const t = await setup();
    const conversation = await t.db.conversation.create({
      data: { listingId: LISTING, sellerId: SELLER, buyerMarket: 'TR', buyerId: BUYER } as never,
    });
    const offer = await t.db.offer.create({
      data: {
        conversationId: conversation.id,
        listingId: LISTING,
        side: 'BUYER',
        amountMinor: 200_000n,
        currency: 'TRY',
        status: 'ACCEPTED',
        expiresAt: new Date(Date.now() + DAY),
      } as never,
    });
    const offerId = encodeId('TR', offer.id as string);
    const result = await t.create('key-00000004', {
      listingId: LISTING,
      offerId,
      fulfillment: 'PICKUP',
    });
    expect(result.order.amounts.buyerTotal.amountMinor).toBe(200_000);
    expect(result.order.amounts.shipping.amountMinor).toBe(0);
    // Başka alıcı aynı teklifi kullanamaz.
    await expect(
      t.create('key-00000005', { listingId: LISTING, offerId, fulfillment: 'PICKUP' }, OTHER),
    ).rejects.toMatchObject({ key: 'payment.errors.listingUnavailable' });
  });
});

describe('kargolu sipariş uçtan uca', () => {
  it('ödeme → platform kodu → kargo teslim aldı → teslim → onay; ilan satıldı', async () => {
    const t = await setup();
    const created = await t.create();
    const orderId = t.uuid(created.order.id);
    await t.pay(orderId);
    expect((await t.order(orderId)).status).toBe('PAID');

    const shipped = await t.shipping.ship(
      auth(SELLER),
      created.order.id,
      { mode: 'PLATFORM', carrier: 'yurtici' },
      META,
    );
    expect(shipped.shipment).toMatchObject({ status: 'CREATED', carrier: 'yurtici' });
    expect(shipped.shipment.shipmentCode).toMatch(/^DEV\d{8}$/);
    // Tekrar zararsız: aynı gönderi.
    const again = await t.shipping.ship(
      auth(SELLER),
      created.order.id,
      { mode: 'PLATFORM', carrier: 'yurtici' },
      META,
    );
    expect(again.shipment.trackingNumber).toBe(shipped.shipment.trackingNumber);
    expect((await t.order(orderId)).status).toBe('PAID');

    const tracking = shipped.shipment.trackingNumber!;
    await t.cargo(tracking, 'ACCEPTED');
    expect((await t.order(orderId)).status).toBe('SHIPPED');
    await t.cargo(tracking, 'DELIVERED');
    expect(await t.cargo(tracking, 'DELIVERED')).toEqual({ duplicate: true });
    const delivered = await t.order(orderId);
    expect(delivered.status).toBe('DELIVERED');
    expect(delivered.approveDeadline).not.toBeNull();

    const detail = await t.orders.detail(auth(BUYER), created.order.id);
    expect(detail.actions).toEqual(['approved', 'issueReported']);
    expect(detail.dispute).toBeNull();
    expect(detail.shipment).toMatchObject({ status: 'DELIVERED', shipmentCode: null });
    expect(detail.shipment?.events.map((e) => e.status)).toEqual(['ACCEPTED', 'DELIVERED']);

    const done = await t.orders.act(auth(BUYER), created.order.id, 'approve', META);
    expect(done.status).toBe('COMPLETED');
    expect((await t.listing()).status).toBe('SOLD');
    expect(await ledger.balance(t.db as never, account.sellerAvailable(SELLER))).toBe(237_500n);
    expect(t.commandsQueue.enqueue).toHaveBeenCalledTimes(1);
    // Her adımda karşı tarafa bir bildirim; tekrar gelen kargo bildirimi yeniden bildirmez.
    expect(t.sent()).toEqual([
      ['orderPaid', SELLER],
      ['orderShipped', BUYER],
      ['orderDelivered', BUYER],
      ['orderCompleted', SELLER],
    ]);
    expect(t.notifications.notifySafely.mock.calls[0]?.[1]).toEqual({
      type: 'orderPaid',
      data: {
        orderId: created.order.id,
        listingTitle: 'Siyah deri bot',
        amount: { amountMinor: 237_500, currency: 'TRY' },
      },
    });
  });

  it('yüksek skor: ödeme alınır, tamamlanınca kazanç RISK onayına kadar bekler', async () => {
    const t = await setup();
    t.risk.result = {
      score: 70,
      signals: [
        { code: 'SAME_PARTY', weight: 40 },
        { code: 'DUPLICATE_PHOTO', weight: 30 },
      ],
      review: true,
    };
    const created = await t.create();
    const orderId = t.uuid(created.order.id);
    expect(t.risk.assessOrder).toHaveBeenCalledWith(
      'TR',
      {
        buyerId: BUYER,
        sellerId: SELLER,
        listingId: LISTING,
        amountMinor: BigInt(created.order.amounts.buyerTotal.amountMinor),
      },
      META,
      expect.any(Date),
    );
    expect(t.risk.record).toHaveBeenCalledWith(
      expect.anything(),
      { orderId },
      BUYER,
      t.risk.result,
    );
    const held = await t.order(orderId);
    expect(held.riskScore).toBe(70);
    expect(held.riskHoldAt).not.toBeNull();

    await t.pay(orderId);
    // Kargo ve teslim adımları uçtan uca testte; burada teslim edilmiş sayılır.
    await t.db.order.update({ where: { id: orderId }, data: { status: 'DELIVERED' } });
    const done = await t.orders.act(auth(BUYER), created.order.id, 'approve', META);
    expect(done.status).toBe('COMPLETED');
    const completed = await t.order(orderId);
    expect(completed.payoutReleaseAt).not.toBeNull();
    expect(completed.payoutReleasedAt).toBeNull();
    // Kazanç emanette: satıcıya defter kaydı ve kuruluşa onay komutu yok.
    expect(await ledger.balance(t.db as never, account.sellerAvailable(SELLER))).toBe(0n);
    expect(t.commandsQueue.enqueue).not.toHaveBeenCalled();
    expect(t.sent()).toContainEqual(['riskHeld', SELLER]);
    const view = await t.orders.detail(auth(SELLER), created.order.id);
    expect(view.payoutReview).toBe(true);
    // Bırakma taraması da dokunmaz.
    await t.timers.sweep('TR', new Date(Date.now() + 60_000));
    expect((await t.order(orderId)).payoutReleasedAt).toBeNull();

    // Görevli onayladı: bırakma kazancı satıcıya geçirir.
    await t.db.order.update({ where: { id: orderId }, data: { riskReviewedAt: new Date() } });
    await t.timers.sweep('TR', new Date(Date.now() + 60_000));
    expect((await t.order(orderId)).payoutReleasedAt).not.toBeNull();
    expect(await ledger.balance(t.db as never, account.sellerAvailable(SELLER))).toBe(237_500n);
  });

  it('elle takip numarası: hemen kargolandı, satıcının listesinde görünür', async () => {
    const t = await setup();
    const created = await t.create();
    const orderId = t.uuid(created.order.id);
    // Ödenmemiş sipariş satıcıya görünmez.
    await expect(t.orders.detail(auth(SELLER), created.order.id)).rejects.toMatchObject({
      key: 'payment.errors.orderNotFound',
    });
    expect(await t.orders.waiting(auth(BUYER))).toEqual({ buyer: 1, seller: 0 });
    await t.pay(orderId);
    // Kargolama sırası satıcıda: özet alış ve satışı ayrı sayar.
    expect(await t.orders.waiting(auth(SELLER))).toEqual({ buyer: 0, seller: 1 });
    const result = await t.shipping.ship(
      auth(SELLER),
      created.order.id,
      { mode: 'MANUAL', carrier: 'aras', trackingNumber: 'ARAS123456' },
      META,
    );
    expect(await t.orders.waiting(auth(SELLER))).toEqual({ buyer: 0, seller: 0 });
    expect(result.order.status).toBe('SHIPPED');
    const page = await t.orders.list(auth(SELLER), 'seller', undefined);
    expect(page.items.map((o) => o.status)).toEqual(['SHIPPED']);
    // Ürün adıyla arama ve durum süzgeci (ADR-0146).
    const found = async (options: Parameters<typeof t.orders.list>[3]) =>
      (await t.orders.list(auth(SELLER), 'seller', undefined, options)).items.length;
    const word = page.items[0]!.listing.title.split(' ')[0]!;
    expect(await found({ q: word.toUpperCase() })).toBe(1);
    expect(await found({ q: 'yokboyle' })).toBe(0);
    expect(await found({ q: word, state: 'open' })).toBe(1);
    expect(await found({ state: 'completed' })).toBe(0);
    // Fotoğrafı olmayan ilanın kapağı boştur; olunca listede ve ayrıntıda aynıdır.
    expect(page.items[0]!.listing.cover).toBeNull();
    await t.db.listingPhoto.create({
      data: { listingId: LISTING, status: 'READY', sortOrder: 0, publicKey: 'listings/tr/bot' },
    });
    const cover = 'http://media.test/listings/tr/bot-320.webp';
    const again = await t.orders.list(auth(SELLER), 'seller', undefined);
    expect(again.items[0]!.listing.cover).toBe(cover);
    expect((await t.orders.detail(auth(SELLER), created.order.id)).listing.cover).toBe(cover);
    // Market ayarında olmayan firma reddedilir.
    await expect(
      t.shipping.ship(auth(SELLER), created.order.id, { mode: 'PLATFORM', carrier: 'econt' }, META),
    ).rejects.toMatchObject({ key: 'payment.errors.carrierUnavailable' });
  });

  it('alıcı satıcı işlemi yapamaz; satıcı ödenmiş siparişi iptal edince ilan yayına döner', async () => {
    const t = await setup();
    const created = await t.create();
    const orderId = t.uuid(created.order.id);
    await t.pay(orderId);
    await expect(
      t.shipping.ship(
        auth(BUYER),
        created.order.id,
        { mode: 'PLATFORM', carrier: 'yurtici' },
        META,
      ),
    ).rejects.toMatchObject({ key: 'payment.errors.invalidTransition' });
    const cancelled = await t.orders.act(auth(SELLER), created.order.id, 'cancel', META);
    expect(cancelled.status).toBe('REFUNDED');
    expect((await t.listing()).status).toBe('ACTIVE');
    expect(await t.db.paymentCommand.count({ where: { type: 'REFUND' } })).toBe(1);
  });
});

describe('zamanlayıcılar', () => {
  it('ödeme süresi dolunca sipariş düşer, ilan yayına döner; anahtarlar temizlenir', async () => {
    const t = await setup();
    const created = await t.create();
    const later = new Date(Date.now() + 31 * 60_000);
    const result = await t.timers.sweep('TR', later);
    expect(result.paymentExpired).toBe(1);
    expect((await t.order(t.uuid(created.order.id))).status).toBe('CANCELLED');
    expect((await t.listing()).status).toBe('ACTIVE');
    // Aynı tarama tekrar: değişiklik yok.
    expect((await t.timers.sweep('TR', later)).paymentExpired).toBe(0);
    const cleanup = await t.timers.sweep('TR', new Date(Date.now() + 49 * 3_600_000));
    expect(cleanup.idempotencyKeysDeleted).toBe(1);
  });

  it('süresi geçmiş ilan siparişten düşünce süresi doldu olur', async () => {
    const t = await setup();
    const created = await t.create();
    await t.db.listing.update({
      where: { id: LISTING },
      data: { expiresAt: new Date(Date.now() + 10 * 60_000) },
    });
    await t.timers.sweep('TR', new Date(Date.now() + 31 * 60_000));
    expect((await t.order(t.uuid(created.order.id))).status).toBe('CANCELLED');
    expect((await t.listing()).status).toBe('EXPIRED');
  });

  it('kargolanmayan sipariş otomatik iade, teslim edilen otomatik onay', async () => {
    const t = await setup();
    const first = await t.create();
    const firstId = t.uuid(first.order.id);
    await t.pay(firstId);
    const autoRefundAt = (await t.order(firstId)).autoRefundAt as Date;
    expect((await t.timers.sweep('TR', new Date(autoRefundAt.getTime() - 1))).autoRefunded).toBe(0);
    expect((await t.timers.sweep('TR', autoRefundAt)).autoRefunded).toBe(1);
    expect((await t.order(firstId)).status).toBe('REFUNDED');
    // Sistem iadesi iki tarafa da bildirilir.
    expect(t.sent().slice(-2)).toEqual([
      ['orderCancelled', BUYER],
      ['orderCancelled', SELLER],
    ]);
    expect((await t.listing()).status).toBe('ACTIVE');

    const second = await t.create('key-00000009');
    const secondId = t.uuid(second.order.id);
    await t.pay(secondId);
    const shipped = await t.shipping.ship(
      auth(SELLER),
      second.order.id,
      { mode: 'PLATFORM', carrier: 'yurtici' },
      META,
    );
    await t.cargo(shipped.shipment.trackingNumber!, 'DELIVERED');
    const deadline = (await t.order(secondId)).approveDeadline as Date;
    expect((await t.timers.sweep('TR', deadline)).autoApproved).toBe(1);
    expect((await t.order(secondId)).status).toBe('COMPLETED');
    expect((await t.listing()).status).toBe('SOLD');
  });
});

describe('hatırlatmalar', () => {
  const HOUR = 3_600_000;
  const reminders = (t: Awaited<ReturnType<typeof setup>>) =>
    t.notifications.notifySafely.mock.calls
      .map(([r, i]) => [i.type, r.userId, (i.data as { hours?: number }).hours])
      .filter(([type]) => String(type).endsWith('DeadlineSoon'));
  const at = (deadline: Date, hours: number) => new Date(deadline.getTime() - hours * HOUR);

  it('kargolama ve onay süresinden 24 saat önce bir kez', async () => {
    const t = await setup();
    const created = await t.create();
    const orderId = t.uuid(created.order.id);
    await t.pay(orderId);
    const shipDeadline = (await t.order(orderId)).shipDeadline as Date;

    expect((await t.timers.sweep('TR', at(shipDeadline, 25))).shipReminders).toBe(0);
    expect((await t.timers.sweep('TR', at(shipDeadline, 23.5))).shipReminders).toBe(1);
    expect((await t.timers.sweep('TR', at(shipDeadline, 2))).shipReminders).toBe(0);
    expect((await t.order(orderId)).shipReminderAt).not.toBeNull();

    const shipped = await t.shipping.ship(
      t.as(SELLER),
      created.order.id,
      { mode: 'PLATFORM', carrier: 'yurtici' },
      META,
    );
    await t.cargo(shipped.shipment.trackingNumber!, 'DELIVERED');
    const approveDeadline = (await t.order(orderId)).approveDeadline as Date;
    expect((await t.timers.sweep('TR', at(approveDeadline, 30))).approveReminders).toBe(0);
    expect((await t.timers.sweep('TR', at(approveDeadline, 10))).approveReminders).toBe(1);
    expect((await t.timers.sweep('TR', at(approveDeadline, 1))).approveReminders).toBe(0);
    expect(reminders(t)).toEqual([
      ['shipDeadlineSoon', SELLER, 24],
      ['approveDeadlineSoon', BUYER, 10],
    ]);
  });

  it('süresi hatırlatma penceresinden kısa sipariş hatırlatılmaz, yine de işaretlenir', async () => {
    const t = await setup();
    const created = await t.create();
    const orderId = t.uuid(created.order.id);
    await t.pay(orderId);
    const now = new Date();
    await t.db.order.update({
      where: { id: orderId },
      data: {
        status: 'DELIVERED',
        deliveredAt: now,
        approveDeadline: new Date(now.getTime() + 20 * HOUR),
      },
    });
    expect((await t.timers.sweep('TR', now)).approveReminders).toBe(0);
    expect((await t.order(orderId)).approveReminderAt).not.toBeNull();
    expect(reminders(t)).toEqual([]);
  });

  it('kapıda ödemede satıcı sipariş açılınca haber alır, kargolama hatırlatılır', async () => {
    const t = await setup({ market: 'BG' });
    await t.db.subMerchant.deleteMany({});
    const created = await t.create('cod-key-0009', {
      listingId: LISTING,
      fulfillment: 'CASH_ON_DELIVERY',
      address: {
        kind: 'POINT',
        fullName: 'Иван Петров',
        phone: '0888 123 456',
        carrier: 'econt',
        pointCode: 'SOF-1234',
      },
    });
    expect(t.sent()).toEqual([['orderCodPlaced', SELLER]]);
    const deadline = (await t.order(t.uuid(created.order.id))).shipDeadline as Date;
    expect((await t.timers.sweep('BG', at(deadline, 3))).shipReminders).toBe(1);
    expect(reminders(t)).toEqual([['shipDeadlineSoon', SELLER, 3]]);
  });
});

describe('orderActions', () => {
  it('rol, durum ve süreye göre', () => {
    const now = new Date('2026-12-10T10:00:00Z');
    const base = {
      status: 'PAID',
      fulfillment: 'SHIPPING',
      paymentDeadline: now,
      shipDeadline: new Date(now.getTime() + DAY),
      autoRefundAt: null,
      approveDeadline: null,
    } as never;
    expect(orderActions(base, 'seller', now)).toEqual(['ship', 'cancelledBySeller']);
    expect(orderActions(base, 'buyer', now)).toEqual([]);
    expect(orderActions(base, 'buyer', new Date(now.getTime() + 2 * DAY))).toEqual([
      'cancelledByBuyer',
    ]);
  });
});

describe('elden teslim (QR/PIN)', () => {
  const pickup = { listingId: LISTING, fulfillment: 'PICKUP' };

  it('satıcı kodu gösterir, yanlış kod sayılır, kilitlenir; yeni kodla teslim tamamlanır', async () => {
    const t = await setup();
    const created = await t.create('pickup-0001', pickup);
    const orderId = t.uuid(created.order.id);
    await t.pay(orderId);
    const paid = await t.order(orderId);
    // Ödemeden 7 gün sonra otomatik iade süresi.
    expect((paid.autoRefundAt as Date).getTime() - (paid.paidAt as Date).getTime()).toBe(7 * DAY);
    expect((await t.orders.detail(t.as(SELLER), created.order.id)).actions).toEqual([
      'handoverCode',
      'cancelledBySeller',
    ]);
    expect((await t.orders.detail(t.as(BUYER), created.order.id)).actions).toEqual([
      'handover',
      'cancelledByBuyer',
    ]);
    // Kodu yalnızca satıcı görür.
    await expect(t.orders.handoverCode(t.as(BUYER), created.order.id)).rejects.toMatchObject({
      key: 'payment.errors.orderNotFound',
    });
    const code = await t.orders.handoverCode(t.as(SELLER), created.order.id);
    expect(code.pin).toMatch(/^\d{6}$/);
    expect(code.qr).toBe(`ARGUS-HO:${created.order.id}:${code.pin}`);
    expect(code.attemptsLeft).toBe(5);
    // Kod saklanmaz: aynı sürümde aynı kod.
    expect((await t.orders.handoverCode(t.as(SELLER), created.order.id)).pin).toBe(code.pin);

    const wrong = code.pin === '000000' ? '111111' : '000000';
    await expect(
      t.orders.handover(t.as(BUYER), created.order.id, wrong, META),
    ).rejects.toMatchObject({
      key: 'payment.errors.handoverInvalid',
      details: { values: { left: 4 } },
    });
    for (let i = 0; i < 4; i += 1) {
      await t.orders.handover(t.as(BUYER), created.order.id, wrong, META).catch(() => undefined);
    }
    await expect(
      t.orders.handover(t.as(BUYER), created.order.id, code.pin, META),
    ).rejects.toMatchObject({ key: 'payment.errors.handoverLocked' });

    const fresh = await t.orders.rotateHandoverCode(t.as(SELLER), created.order.id);
    expect(fresh.attemptsLeft).toBe(5);
    expect((await t.order(orderId)).handoverVersion).toBe(1);
    // Başka siparişin QR'ı geçmez.
    await expect(
      t.orders.handover(t.as(BUYER), created.order.id, `ARGUS-HO:tr_${id(77)}:${fresh.pin}`, META),
    ).rejects.toMatchObject({ key: 'payment.errors.handoverInvalid' });
    const done = await t.orders.handover(t.as(BUYER), created.order.id, fresh.qr, META);
    expect(done.status).toBe('COMPLETED');
    expect((await t.listing()).status).toBe('SOLD');
    expect(await ledger.balance(t.db as never, account.sellerAvailable(SELLER))).toBe(237_500n);
    expect(await t.db.paymentCommand.count({ where: { type: 'APPROVE' } })).toBe(1);
  });

  it('7 gün teslim yoksa otomatik iade', async () => {
    const t = await setup();
    const created = await t.create('pickup-0002', pickup);
    const orderId = t.uuid(created.order.id);
    await t.pay(orderId);
    const autoRefundAt = (await t.order(orderId)).autoRefundAt as Date;
    expect((await t.timers.sweep('TR', autoRefundAt)).autoRefunded).toBe(1);
    expect((await t.order(orderId)).status).toBe('REFUNDED');
    expect((await t.listing()).status).toBe('ACTIVE');
  });
});

describe('BG kapıda ödeme + kontrol', () => {
  const POINT = {
    kind: 'POINT',
    fullName: 'Иван Петров',
    phone: '0888 123 456',
    carrier: 'econt',
    pointCode: 'SOF-1234',
  };
  const cod = { listingId: LISTING, fulfillment: 'CASH_ON_DELIVERY', address: POINT };

  it('online ödeme yok; kargo kodu, tahsilat; komisyon satıcı cüzdanından', async () => {
    const t = await setup({ market: 'BG' });
    // Kapıda ödemede satıcının kuruluş kaydı gerekmez.
    await t.db.subMerchant.deleteMany({});
    const created = await t.create('cod-key-0001', cod);
    expect(created.checkout).toBeNull();
    expect(created.order).toMatchObject({ status: 'AWAITING_SHIPMENT', actions: [] });
    // BG M sınıfı 6,50 €; komisyon %5.
    expect(created.order.amounts.buyerTotal).toEqual({ amountMinor: 250_650, currency: 'EUR' });
    const orderId = t.uuid(created.order.id);
    expect((await t.order(orderId)).shipDeadline).not.toBeNull();

    // Elle takip numarası ve kapıda ödemesiz firma reddedilir.
    await expect(
      t.shipping.ship(
        t.as(SELLER),
        created.order.id,
        { mode: 'MANUAL', carrier: 'econt', trackingNumber: 'ECONT12345' },
        META,
      ),
    ).rejects.toMatchObject({ key: 'payment.errors.carrierUnavailable' });
    await expect(
      t.shipping.ship(
        t.as(SELLER),
        created.order.id,
        { mode: 'PLATFORM', carrier: 'boxnow' },
        META,
      ),
    ).rejects.toMatchObject({ key: 'payment.errors.carrierUnavailable' });
    const shipped = await t.shipping.ship(
      t.as(SELLER),
      created.order.id,
      { mode: 'PLATFORM', carrier: 'econt' },
      META,
    );
    const tracking = shipped.shipment.trackingNumber as string;
    await t.cargo(tracking, 'ACCEPTED');
    expect((await t.order(orderId)).status).toBe('SHIPPED');
    await t.cargo(tracking, 'DELIVERED');
    const done = await t.order(orderId);
    expect(done.status).toBe('COMPLETED');
    expect(done.deliveredAt).not.toBeNull();
    expect((await t.listing()).status).toBe('SOLD');
    // Nakit platformdan geçmez: satıcının cüzdanında komisyon borcu, kuryenin aktardığı tutar.
    const db = t.db as never;
    expect(await ledger.balance(db, account.sellerAvailable(SELLER))).toBe(-12_500n);
    expect(await ledger.balance(db, account.codCourier)).toBe(250_000n);
    expect(await ledger.balance(db, account.shipping)).toBe(650n);
    expect(await ledger.balance(db, account.commission)).toBe(12_500n);
    expect(await ledger.trialBalance(db)).toBe(0n);
    expect(t.commandsQueue.enqueue).not.toHaveBeenCalled();
  });

  it('alıcı teslim almazsa iptal, ilan yayına; ret sınırı ve açık sipariş sınırı', async () => {
    const t = await setup({ market: 'BG' });
    const refuse = async (key: string) => {
      const created = await t.create(key, cod);
      const shipped = await t.shipping.ship(
        t.as(SELLER),
        created.order.id,
        { mode: 'PLATFORM', carrier: 'econt' },
        META,
      );
      await t.cargo(shipped.shipment.trackingNumber as string, 'ACCEPTED');
      await t.cargo(shipped.shipment.trackingNumber as string, 'RETURNED');
      return t.uuid(created.order.id);
    };
    const first = await refuse('cod-key-0002');
    const row = await t.order(first);
    expect(row.status).toBe('CANCELLED');
    expect(row.codRefusedAt).not.toBeNull();
    expect((await t.listing()).status).toBe('ACTIVE');
    // İptal edilen kapıda ödemeli sipariş satıcıya görünür.
    expect((await t.orders.list(t.as(SELLER), 'seller', undefined)).items).toHaveLength(1);
    await refuse('cod-key-0003');
    await expect(t.create('cod-key-0004', cod)).rejects.toMatchObject({
      key: 'payment.errors.codBlocked',
    });
  });

  it('satıcı kargolamazsa alıcı iptal eder, süre dolunca kendiliğinden iptal', async () => {
    const t = await setup({ market: 'BG' });
    const created = await t.create('cod-key-0005', cod);
    const orderId = t.uuid(created.order.id);
    await expect(t.orders.act(t.as(BUYER), created.order.id, 'cancel', META)).rejects.toMatchObject(
      { key: 'payment.errors.notYet' },
    );
    const row = await t.order(orderId);
    expect((await t.timers.sweep('BG', row.autoRefundAt as Date)).codExpired).toBe(1);
    expect((await t.order(orderId)).status).toBe('CANCELLED');
    expect((await t.listing()).status).toBe('ACTIVE');
  });

  it('TR marketinde kapıda ödeme yok; satıcı borç sınırı', async () => {
    const tr = await setup();
    await expect(
      tr.create('cod-key-0006', {
        listingId: LISTING,
        fulfillment: 'CASH_ON_DELIVERY',
        address: ADDRESS,
      }),
    ).rejects.toMatchObject({ key: 'payment.errors.fulfillmentUnavailable' });

    const t = await setup({ market: 'BG' });
    await ledger.post(t.db as never, {
      kind: 'test.debt',
      idempotencyKey: 'test-debt',
      currency: 'EUR',
      lines: [
        { account: account.sellerAvailable(SELLER), amountMinor: -5_001n },
        { account: account.commission, amountMinor: 5_001n },
      ],
    });
    await expect(t.create('cod-key-0007', cod)).rejects.toMatchObject({
      key: 'payment.errors.codUnavailable',
    });
  });
});

describe('anında teslimli dijital kodlar (Faz 6b)', () => {
  const EPIN = id(11);
  const digitalBody = (quantity: number) => ({ listingId: EPIN, fulfillment: 'DIGITAL', quantity });

  /** 100,00 ₺'lik e-pin ilanı ve `stock` adet kod. */
  async function digitalSetup(stock = 5) {
    const t = await setup();
    await t.db.category.create({
      data: { id: id(31), key: 'digital.epin', listingType: 'DIGITAL' } as never,
    });
    await t.db.listing.create({
      data: {
        id: EPIN,
        sellerId: SELLER,
        categoryId: id(31),
        status: 'ACTIVE',
        title: 'Valorant 1000 VP',
        description: 'Anında teslim Valorant 1000 VP kodu.',
        originalLocale: 'tr',
        priceMinor: 10_000n,
        currency: 'TRY',
        delivery: ['DIGITAL'],
        attributes: { deliveryType: 'instant' },
        safePayment: true,
        expiresAt: new Date(Date.now() + 30 * DAY),
      } as never,
    });
    for (let n = 1; n <= stock; n += 1) {
      await t.db.digitalCode.create({
        data: {
          listingId: EPIN,
          sellerId: SELLER,
          codeEnc: `enc-${n}`,
          codeHash: `hash-${n}`,
          hint: `000${n}`,
          uploadId: id(40),
          createdAt: new Date(Date.now() - (stock - n) * 1000),
        } as never,
      });
    }
    const codes = (status?: string) =>
      t.db.digitalCode.findMany({ where: status ? { status } : {}, orderBy: { createdAt: 'asc' } });
    const buy = (quantity: number, key: string, who = BUYER) =>
      t.create(key, digitalBody(quantity), who);
    return {
      ...t,
      codes,
      buy,
      epin: () => t.db.listing.findUniqueOrThrow({ where: { id: EPIN } }),
    };
  }

  it('teklif: adet × fiyat, kargo yok; adet sınırı ve stok', async () => {
    const t = await digitalSetup(5);
    const quote = await t.orders.quote(t.as(BUYER), 'tr', digitalBody(3) as never);
    expect(quote.amounts).toMatchObject({
      item: { amountMinor: 30_000 },
      shipping: { amountMinor: 0 },
      buyerTotal: { amountMinor: 30_000 },
    });
    expect(quote).toMatchObject({
      quantity: 3,
      digital: { delivery: 'INSTANT', available: 5, maxQuantity: 5 },
    });
    await expect(t.orders.quote(t.as(BUYER), 'tr', digitalBody(11) as never)).rejects.toMatchObject(
      {
        key: 'common.errors.validation',
        details: { fields: [{ field: 'quantity', code: 'too_big' }] },
      },
    );
    await expect(t.orders.quote(t.as(BUYER), 'tr', digitalBody(6) as never)).rejects.toMatchObject({
      key: 'digital.errors.outOfStock',
    });
    // Fiziksel üründe adet 1; dijital teslim yalnızca dijital ilanda.
    await expect(
      t.orders.quote(t.as(BUYER), 'tr', {
        listingId: LISTING,
        fulfillment: 'PICKUP',
        quantity: 2,
      } as never),
    ).rejects.toMatchObject({ key: 'common.errors.validation' });
    await expect(
      t.orders.quote(t.as(BUYER), 'tr', { listingId: LISTING, fulfillment: 'DIGITAL' } as never),
    ).rejects.toMatchObject({ key: 'payment.errors.fulfillmentUnavailable' });
  });

  it('sipariş kodları ayırır, ilan yayında kalır; stok yetmezse sipariş yok', async () => {
    const t = await digitalSetup(5);
    const first = await t.buy(2, 'key-digital-01');
    expect(first.order).toMatchObject({
      status: 'PENDING_PAYMENT',
      fulfillment: 'DIGITAL',
      quantity: 2,
      digital: { delivery: 'INSTANT', codesViewedAt: null },
    });
    expect((await t.epin()).status).toBe('ACTIVE');
    const firstId = t.uuid(first.order.id);
    const reserved = await t.codes('RESERVED');
    expect(reserved.map((c) => c.hint)).toEqual(['0001', '0002']);
    expect(reserved.every((c) => c.orderId === firstId)).toBe(true);

    // Aynı ilana başka alıcının eşzamanlı siparişi: kalan kodlardan.
    const second = await t.buy(3, 'key-digital-02', OTHER);
    expect(second.order.quantity).toBe(3);
    await expect(t.buy(1, 'key-digital-03')).rejects.toMatchObject({
      key: 'digital.errors.outOfStock',
    });
    expect(await t.db.order.count({})).toBe(2);
  });

  it('ödeme: kodlar hemen teslim, satıcıya "satıldı"; onayla tamamlanır', async () => {
    const t = await digitalSetup(3);
    const created = await t.buy(2, 'key-digital-01');
    const orderId = t.uuid(created.order.id);
    await t.pay(orderId);

    const delivered = await t.order(orderId);
    expect(delivered.status).toBe('DELIVERED');
    expect(delivered.deliveredAt).not.toBeNull();
    // Dijitalde onay süresi 24 saat.
    expect(
      (delivered.approveDeadline as Date).getTime() - (delivered.deliveredAt as Date).getTime(),
    ).toBe(24 * 3_600_000);
    expect((await t.codes('SOLD')).map((c) => c.hint)).toEqual(['0001', '0002']);
    expect((await t.epin()).status).toBe('ACTIVE');
    const events = await t.db.orderEvent.findMany({ where: { orderId } });
    expect(events.map((e) => [e.event, e.actor])).toEqual([
      ['paid', 'PROVIDER'],
      ['digitalDelivered', 'SYSTEM'],
    ]);
    // Ödeme anında satıcıya "kargola" bildirimi gitmez.
    expect(t.sent()).toEqual([
      ['digitalCodesReady', BUYER],
      ['digitalSold', SELLER],
    ]);
    expect(t.notifications.notifySafely.mock.calls[1]?.[1]).toEqual({
      type: 'digitalSold',
      data: {
        orderId: created.order.id,
        listingTitle: 'Valorant 1000 VP',
        amount: { amountMinor: 19_000, currency: 'TRY' },
        quantity: 2,
      },
    });
    const detail = await t.orders.detail(t.as(BUYER), created.order.id);
    expect(detail.actions).toEqual(['codes', 'approved', 'issueReported']);
    const sellerView = await t.orders.detail(t.as(SELLER), created.order.id);
    expect(sellerView.actions).toEqual([]);

    const done = await t.orders.act(t.as(BUYER), created.order.id, 'approve', META);
    expect(done.status).toBe('COMPLETED');
    expect(await ledger.balance(t.db as never, account.sellerAvailable(SELLER))).toBe(19_000n);
  });

  it('son kodlar satılınca ilan satıldı olur', async () => {
    const t = await digitalSetup(2);
    const created = await t.buy(2, 'key-digital-01');
    await t.pay(t.uuid(created.order.id));
    expect(await t.epin()).toMatchObject({ status: 'SOLD' });
    expect(await t.db.listingEvent.findFirst({ where: { listingId: EPIN } })).toMatchObject({
      fromStatus: 'ACTIVE',
      toStatus: 'SOLD',
      reason: `order:${t.uuid(created.order.id)}`,
    });
  });

  it('ödenmeyen siparişin kodları stoka döner', async () => {
    const t = await digitalSetup(2);
    const created = await t.buy(2, 'key-digital-01');
    const result = await t.timers.sweep('TR', new Date(Date.now() + 31 * 60_000));
    expect(result.paymentExpired).toBe(1);
    expect((await t.order(t.uuid(created.order.id))).status).toBe('CANCELLED');
    const codes = await t.codes();
    expect(codes.every((c) => c.status === 'AVAILABLE' && c.orderId === null)).toBe(true);
    expect((await t.epin()).status).toBe('ACTIVE');
  });

  it('teslim gecikirse tarama yeniden dener; teslim süresi geçince alıcı iptal eder', async () => {
    const t = await digitalSetup(4);
    const created = await t.buy(1, 'key-digital-01');
    const orderId = t.uuid(created.order.id);
    // Ödeme kaydedildi ama zincir teslim yapılamadı (ör. süreç çöktü): sipariş PAID kaldı.
    const paidAt = new Date();
    await t.db.order.update({
      where: { id: orderId },
      data: {
        status: 'PAID',
        paidAt,
        shipDeadline: new Date(paidAt.getTime() + 60 * 60_000),
        autoRefundAt: new Date(paidAt.getTime() + DAY),
      },
    });
    expect((await t.timers.sweep('TR', new Date(paidAt.getTime() + 30_000))).digitalDelivered).toBe(
      0,
    );
    const swept = await t.timers.sweep('TR', new Date(paidAt.getTime() + 2 * 60_000));
    expect(swept.digitalDelivered).toBe(1);
    expect((await t.order(orderId)).status).toBe('DELIVERED');

    // İkinci sipariş (teslim olmadı): süre (1 saat) dolmadan alıcı iptal edemez, sonra iade.
    const other = await t.buy(2, 'key-digital-02');
    const otherId = t.uuid(other.order.id);
    await t.db.order.update({
      where: { id: otherId },
      data: {
        status: 'PAID',
        paidAt,
        shipDeadline: new Date(paidAt.getTime() + 60 * 60_000),
        autoRefundAt: new Date(paidAt.getTime() + DAY),
      },
    });
    await expect(
      t.orders.act(t.as(BUYER), other.order.id, 'cancel', META, new Date(paidAt.getTime() + 1000)),
    ).rejects.toMatchObject({ key: 'payment.errors.notYet' });
    const cancelled = await t.orders.act(
      t.as(BUYER),
      other.order.id,
      'cancel',
      META,
      new Date(paidAt.getTime() + 61 * 60_000),
    );
    expect(cancelled.status).toBe('REFUNDED');
    const released = await t.db.digitalCode.findMany({ where: { orderId: otherId } });
    expect(released).toHaveLength(0);
    expect(await t.db.digitalCode.count({ where: { status: 'AVAILABLE' } })).toBe(3);
  });
});

describe('elle teslimli dijital (Faz 6c)', () => {
  const GOLD = id(12);
  const INSTANT = id(13);
  const NOTE = 'Karakter: ArgusKnight, sunucu: Marmara';
  const goldBody = (quantity: number, buyerNote: string | undefined = NOTE) => ({
    listingId: GOLD,
    fulfillment: 'DIGITAL',
    quantity,
    ...(buyerNote ? { buyerNote } : {}),
  });

  /** 50,00 ₺'lik oyun parası ilanı (elle teslim) ve stoku. */
  async function manualSetup(stock: number | null = 3) {
    const t = await setup();
    await t.db.category.create({
      data: { id: id(31), key: 'digital.gameCurrency', listingType: 'DIGITAL' } as never,
    });
    for (const [listingId, deliveryType] of [
      [GOLD, 'manual'],
      [INSTANT, 'instant'],
    ] as const) {
      await t.db.listing.create({
        data: {
          id: listingId,
          sellerId: SELLER,
          categoryId: id(31),
          status: 'ACTIVE',
          title: 'Metin2 100 won',
          description: 'Marmara sunucusunda 100 won, 1 saat içinde teslim.',
          originalLocale: 'tr',
          priceMinor: 5_000n,
          currency: 'TRY',
          delivery: ['DIGITAL'],
          attributes: { deliveryType },
          safePayment: true,
          stock: listingId === GOLD ? stock : null,
          expiresAt: new Date(Date.now() + 30 * DAY),
        } as never,
      });
    }
    const buy = (quantity: number, key: string, who = BUYER, note: string | undefined = NOTE) =>
      t.create(key, goldBody(quantity, note), who);
    const gold = () => t.db.listing.findUniqueOrThrow({ where: { id: GOLD } });
    /** Satıcının yüklediği kanıt görseli (depolamada var sayılır). */
    const proof = async (publicId: string, contentType = 'image/png') => {
      const ticket = await t.delivery.createProofUpload(t.as(SELLER), publicId, contentType, 1000);
      t.objects.set(ticket.key, { contentType, size: 1000 });
      return ticket.key;
    };
    return { ...t, buy, gold, proof };
  }

  it('tatildeki satıcıdan alınamaz; dönünce ve anında teslimli kodda alınır (ADR-0136)', async () => {
    const t = await manualSetup();
    const awayUntil = new Date(Date.now() + 3 * DAY);
    await t.db.user.update({ where: { id: SELLER }, data: { awayUntil } });
    const quote = (body: Record<string, unknown>) =>
      t.orders.quote(t.as(BUYER), 'tr', body as never);
    const shoe = { listingId: LISTING, fulfillment: 'PICKUP' };
    const instant = { listingId: INSTANT, fulfillment: 'DIGITAL' };
    await expect(quote(shoe)).rejects.toMatchObject({
      key: 'payment.errors.sellerAway',
      status: 409,
    });
    await expect(quote(goldBody(1))).rejects.toMatchObject({ key: 'payment.errors.sellerAway' });
    // Kod kendiliğinden teslim edilir: engel tatil değil, yüklü kod olmaması.
    await expect(quote(instant)).rejects.toMatchObject({ key: 'digital.errors.outOfStock' });
    // Dönüş anı geçti; bakım işi daha çalışmadı.
    await t.db.user.update({
      where: { id: SELLER },
      data: { awayUntil: new Date(Date.now() - 1) },
    });
    await expect(quote(shoe)).resolves.toMatchObject({ quantity: 1 });
  });

  it('stok: yalnızca sahibin elle teslimli ilanı, sınır; satılan ilan yeniden yayına girer', async () => {
    const t = await manualSetup(null);
    await expect(t.delivery.setStock(t.as(OTHER), GOLD, 5)).rejects.toMatchObject({
      key: 'listing.errors.notFound',
    });
    await expect(t.delivery.setStock(t.as(SELLER), INSTANT, 5)).rejects.toMatchObject({
      key: 'digital.errors.notManual',
    });
    await expect(t.delivery.setStock(t.as(SELLER), GOLD, 100_001)).rejects.toMatchObject({
      key: 'common.errors.validation',
    });
    // Stok girilmemiş ilan satın alınamaz.
    await expect(t.buy(1, 'key-manual-01')).rejects.toMatchObject({
      key: 'digital.errors.outOfStock',
    });
    expect(await t.delivery.setStock(t.as(SELLER), GOLD, 5)).toEqual({ stock: 5 });

    await t.db.listing.update({ where: { id: GOLD }, data: { status: 'SOLD', stock: 0 } });
    await t.delivery.setStock(t.as(SELLER), GOLD, 2);
    expect(await t.gold()).toMatchObject({ status: 'ACTIVE', stock: 2, soldAt: null });
  });

  it('sipariş: teslim bilgisi zorunlu, stok sipariş açılınca düşer; ödemede teslim beklenir', async () => {
    const t = await manualSetup(3);
    await expect(t.buy(1, 'key-manual-01', BUYER, '')).rejects.toMatchObject({
      key: 'common.errors.validation',
      details: { fields: [{ field: 'buyerNote', code: 'required' }] },
    });
    const quote = await t.orders.quote(t.as(BUYER), 'tr', goldBody(2, undefined) as never);
    expect(quote.digital).toEqual({
      delivery: 'MANUAL',
      available: 3,
      maxQuantity: 3,
      mediated: false,
    });

    const created = await t.buy(2, 'key-manual-02');
    expect(created.order).toMatchObject({ quantity: 2, digital: { delivery: 'MANUAL' } });
    expect((await t.gold()).stock).toBe(1);
    await expect(t.buy(2, 'key-manual-03', OTHER)).rejects.toMatchObject({
      key: 'digital.errors.outOfStock',
    });
    const orderId = t.uuid(created.order.id);
    expect(t.pii.decrypt('TR', (await t.order(orderId)).buyerNoteEnc as string)).toBe(NOTE);

    await t.pay(orderId);
    const paid = await t.order(orderId);
    expect(paid.status).toBe('PAID');
    expect((paid.shipDeadline as Date).getTime() - (paid.paidAt as Date).getTime()).toBe(
      60 * 60_000,
    );
    expect(t.sent()).toEqual([['orderPaid', SELLER]]);
    const sellerView = await t.orders.detail(t.as(SELLER), created.order.id);
    expect(sellerView.actions).toEqual(['deliver', 'cancelledBySeller']);
    const buyerView = await t.orders.detail(t.as(BUYER), created.order.id);
    expect(buyerView.actions).toEqual([]);
    // Satıcı alıcının teslim bilgisini görür.
    expect(await t.delivery.details(t.as(SELLER), created.order.id)).toMatchObject({
      role: 'seller',
      buyerNote: NOTE,
      note: null,
      proofs: [],
    });
  });

  it('teslim: not zorunlu, görsel isteğe bağlı; 24 saat onay, alıcı notu ve görselleri görür', async () => {
    const t = await manualSetup(3);
    const created = await t.buy(1, 'key-manual-01');
    const publicId = created.order.id;
    await t.pay(t.uuid(publicId));

    await expect(
      t.delivery.createProofUpload(t.as(BUYER), publicId, 'image/png', 1000),
    ).rejects.toMatchObject({ key: 'payment.errors.orderNotFound' });
    await expect(
      t.delivery.createProofUpload(t.as(SELLER), publicId, 'image/gif', 1000),
    ).rejects.toMatchObject({ key: 'common.errors.validation' });
    await expect(
      t.delivery.createProofUpload(t.as(SELLER), publicId, 'image/png', 11 * 1024 * 1024),
    ).rejects.toMatchObject({ key: 'common.errors.validation' });
    const key = await t.proof(publicId);
    expect(key).toMatch(new RegExp(`^orders/tr/${t.uuid(publicId)}/proofs/[0-9a-f-]{36}$`));

    const deliver = (proofKeys: string[]) =>
      t.delivery.deliver(t.as(SELLER), publicId, { note: 'İşlem no 48213', proofKeys }, META);
    await expect(deliver([`orders/tr/${id(77)}/proofs/${id(78)}`])).rejects.toMatchObject({
      key: 'common.errors.validation',
    });
    await expect(deliver([`orders/tr/${t.uuid(publicId)}/proofs/${id(79)}`])).rejects.toMatchObject(
      { key: 'digital.errors.proofMissing' },
    );

    const delivered = await deliver([key]);
    expect(delivered).toMatchObject({ status: 'DELIVERED', actions: [] });
    const row = await t.order(t.uuid(publicId));
    expect((row.approveDeadline as Date).getTime() - (row.deliveredAt as Date).getTime()).toBe(
      24 * 3_600_000,
    );
    expect(await t.delivery.details(t.as(BUYER), publicId)).toEqual({
      role: 'buyer',
      buyerNote: NOTE,
      note: 'İşlem no 48213',
      proofs: [{ url: `http://s3/signed/${key}` }],
      deliveredAt: (row.deliveredAt as Date).toISOString(),
    });
    expect(t.sent()).toEqual([
      ['orderPaid', SELLER],
      ['orderDelivered', BUYER],
    ]);
    const buyerView = await t.orders.detail(t.as(BUYER), publicId);
    expect(buyerView.actions).toEqual(['approved', 'issueReported']);
    await expect(deliver([])).rejects.toMatchObject({ key: 'payment.errors.invalidTransition' });
    // Stokta 2 kaldı: ilan yayında.
    expect((await t.gold()).status).toBe('ACTIVE');
  });

  it('son adetler teslim edilince ve bekleyen sipariş yoksa ilan satıldı', async () => {
    const t = await manualSetup(2);
    const first = await t.buy(1, 'key-manual-01');
    const second = await t.buy(1, 'key-manual-02', OTHER);
    await t.pay(t.uuid(first.order.id));
    await t.pay(t.uuid(second.order.id));
    await t.delivery.deliver(t.as(SELLER), first.order.id, { note: 'Teslim', proofKeys: [] }, META);
    // Diğer sipariş teslim bekliyor (iptal edilirse stok geri gelir): ilan yayında.
    expect((await t.gold()).status).toBe('ACTIVE');
    await t.delivery.deliver(
      t.as(SELLER),
      second.order.id,
      { note: 'Teslim', proofKeys: [] },
      META,
    );
    expect(await t.gold()).toMatchObject({ status: 'SOLD', stock: 0 });
  });

  it('teslim edilmezse 1 saat sonra alıcı iptal eder, 24 saatte otomatik iade; stok geri döner', async () => {
    const t = await manualSetup(3);
    const first = await t.buy(1, 'key-manual-01');
    const second = await t.buy(2, 'key-manual-02', OTHER);
    await t.pay(t.uuid(first.order.id));
    await t.pay(t.uuid(second.order.id));
    expect((await t.gold()).stock).toBe(0);

    const paidAt = (await t.order(t.uuid(first.order.id))).paidAt as Date;
    const at = (minutes: number) => new Date(paidAt.getTime() + minutes * 60_000);
    await expect(
      t.orders.act(t.as(BUYER), first.order.id, 'cancel', META, at(59)),
    ).rejects.toMatchObject({ key: 'payment.errors.notYet' });
    const cancelled = await t.orders.act(t.as(BUYER), first.order.id, 'cancel', META, at(61));
    expect(cancelled.status).toBe('REFUNDED');
    expect((await t.gold()).stock).toBe(1);

    const swept = await t.timers.sweep('TR', at(24 * 60 + 1));
    expect(swept.autoRefunded).toBe(1);
    expect((await t.order(t.uuid(second.order.id))).status).toBe('REFUNDED');
    expect((await t.gold()).stock).toBe(3);
  });
});

describe('hesap satışı (Faz 6d)', () => {
  const ACCOUNT = id(14);
  const CREDENTIALS = { login: 'argus_knight', password: 'S3cret!pass', notes: 'Kurtarma: 1234' };
  const body = { listingId: ACCOUNT, fulfillment: 'DIGITAL' };

  /** 1.000,00 ₺'lik oyun hesabı ilanı; devir şekli satıcının seçimi. */
  async function accountSetup(mediation: 'direct' | 'mediated' = 'direct') {
    const t = await setup();
    vi.mocked(t.catalog.categoryKeys).mockResolvedValue(['digital', 'digital.gameAccount']);
    await t.db.category.create({
      data: { id: id(31), key: 'digital.gameAccount', listingType: 'DIGITAL' } as never,
    });
    await t.db.listing.create({
      data: {
        id: ACCOUNT,
        sellerId: SELLER,
        categoryId: id(31),
        status: 'ACTIVE',
        title: 'Valorant Immortal hesap',
        description: 'Immortal 2, 40 skin, ilk e-posta dahil devredilir.',
        originalLocale: 'tr',
        priceMinor: 100_000n,
        currency: 'TRY',
        delivery: ['DIGITAL'],
        attributes: { deliveryType: 'account', mediation, game: 'valorant' },
        safePayment: true,
        expiresAt: new Date(Date.now() + 30 * DAY),
      } as never,
    });
    const account = () => t.db.listing.findUniqueOrThrow({ where: { id: ACCOUNT } });
    /** Sipariş, ödeme ve satıcının hesap bilgilerini iletmesi. */
    const delivered = async (key = 'key-account-01', who = BUYER) => {
      const created = await t.create(key, body, who);
      await t.pay(t.uuid(created.order.id));
      await t.accounts.deliver(t.as(SELLER), created.order.id, CREDENTIALS, META);
      return created.order.id;
    };
    /** Alıcı bilgileri görür, kontrol listesini onaylar ve siparişi onaylar. */
    const completed = async (publicId: string, at: Date) => {
      await t.accounts.reveal(t.as(BUYER), publicId, META, at);
      await t.accounts.confirmChecklist(t.as(BUYER), publicId, at);
      return t.orders.act(t.as(BUYER), publicId, 'approve', META, at);
    };
    return { ...t, account, delivered, completed };
  }

  it('komisyon: aracısız %6, aracılı %10 (satıcının seçimi); adet 1', async () => {
    const direct = await accountSetup('direct');
    const quote = await direct.orders.quote(direct.as(BUYER), 'tr', body as never);
    expect(quote.amounts.sellerCommission).toEqual({ amountMinor: 6_000, currency: 'TRY' });
    expect(quote.amounts.buyerTotal).toEqual({ amountMinor: 100_000, currency: 'TRY' });
    expect(quote.digital).toEqual({
      delivery: 'ACCOUNT',
      available: 1,
      maxQuantity: 1,
      mediated: false,
    });
    await expect(
      direct.orders.quote(direct.as(BUYER), 'tr', { ...body, quantity: 2 } as never),
    ).rejects.toMatchObject({ key: 'common.errors.validation' });

    const mediated = await accountSetup('mediated');
    const created = await mediated.create('key-account-01', body);
    expect(created.order.amounts.sellerCommission).toEqual({
      amountMinor: 10_000,
      currency: 'TRY',
    });
    expect(created.order.digital).toMatchObject({ delivery: 'ACCOUNT', mediated: true });
  });

  it('devir: ilan rezerve, şifreli bilgi, 48 saat onay; kontrol listesi olmadan onay yok', async () => {
    const t = await accountSetup();
    const created = await t.create('key-account-01', body);
    expect((await t.account()).status).toBe('RESERVED');
    await expect(t.create('key-account-02', body, OTHER)).rejects.toMatchObject({
      key: 'payment.errors.listingUnavailable',
    });
    const publicId = created.order.id;
    await t.pay(t.uuid(publicId));
    expect((await t.orders.detail(t.as(SELLER), publicId)).actions).toEqual([
      'deliverAccount',
      'cancelledBySeller',
    ]);
    await expect(
      t.accounts.deliver(t.as(BUYER), publicId, CREDENTIALS, META),
    ).rejects.toMatchObject({ key: 'payment.errors.orderNotFound' });
    const delivered = await t.accounts.deliver(t.as(SELLER), publicId, CREDENTIALS, META);
    expect(delivered.status).toBe('DELIVERED');
    const row = await t.order(t.uuid(publicId));
    expect((row.approveDeadline as Date).getTime() - (row.deliveredAt as Date).getTime()).toBe(
      48 * 3_600_000,
    );
    expect(row.accountEnc).not.toContain('S3cret');
    expect((await t.account()).status).toBe('SOLD');
    expect((await t.orders.detail(t.as(BUYER), publicId)).actions).toEqual([
      'account',
      'checklist',
      'issueReported',
    ]);

    await expect(t.orders.act(t.as(BUYER), publicId, 'approve', META)).rejects.toMatchObject({
      key: 'digital.errors.checklistRequired',
    });
    await expect(t.accounts.confirmChecklist(t.as(BUYER), publicId)).rejects.toMatchObject({
      key: 'digital.errors.accountNotViewed',
    });
    await expect(t.accounts.reveal(t.as(SELLER), publicId, META)).rejects.toMatchObject({
      key: 'payment.errors.orderNotFound',
    });
    const shown = await t.accounts.reveal(t.as(BUYER), publicId, META);
    expect(shown).toMatchObject({
      account: CREDENTIALS,
      mediated: false,
      checklist: ['password', 'email', 'twoFactor', 'recovery', 'sessions'],
      checklistConfirmedAt: null,
    });
    expect(await t.db.digitalCodeView.count({ where: { orderId: t.uuid(publicId) } })).toBe(1);
    await t.accounts.confirmChecklist(t.as(BUYER), publicId);
    expect((await t.orders.detail(t.as(BUYER), publicId)).actions).toEqual([
      'account',
      'approved',
      'issueReported',
    ]);
  });

  it('kazanç 14 gün emanette bekler, sonra bırakılır; defter ve kuruluş onayı o zaman', async () => {
    const t = await accountSetup();
    const publicId = await t.delivered();
    const done = new Date(Date.now() + 3_600_000);
    const completed = await t.completed(publicId, done);
    expect(completed.status).toBe('COMPLETED');
    expect(completed.digital?.payout).toEqual({
      releaseAt: new Date(done.getTime() + 14 * DAY).toISOString(),
      releasedAt: null,
      heldAt: null,
    });
    expect(completed.actions).toEqual(['account', 'recovery']);
    const seller = account.sellerAvailable(SELLER);
    expect(await ledger.balance(t.db as never, seller)).toBe(0n);
    expect(t.commandsQueue.enqueue).not.toHaveBeenCalled();

    const releaseAt = new Date(done.getTime() + 14 * DAY);
    expect((await t.timers.sweep('TR', new Date(releaseAt.getTime() - 1))).payoutsReleased).toBe(0);
    expect((await t.timers.sweep('TR', releaseAt)).payoutsReleased).toBe(1);
    expect(await ledger.balance(t.db as never, seller)).toBe(94_000n);
    expect(t.commandsQueue.enqueue).toHaveBeenCalledTimes(1);
    expect((await t.timers.sweep('TR', releaseAt)).payoutsReleased).toBe(0);
    const row = await t.order(t.uuid(publicId));
    expect(row.payoutReleasedAt).toEqual(releaseAt);
    const events = await t.db.orderEvent.findMany({ where: { orderId: t.uuid(publicId) } });
    expect(events.map((e) => e.event)).toContain('payoutReleased');
  });

  it('alıcı bekleme süresinde geri alma bildirirse kazanç bırakılmaz; süre geçince bildirilemez', async () => {
    const t = await accountSetup();
    const publicId = await t.delivered();
    const done = new Date(Date.now() + 3_600_000);
    await t.completed(publicId, done);
    await expect(t.accounts.reportRecovery(t.as(SELLER), publicId, META)).rejects.toMatchObject({
      key: 'payment.errors.orderNotFound',
    });
    const held = await t.accounts.reportRecovery(t.as(BUYER), publicId, META, done);
    expect(held.payoutHeldAt).toBe(done.toISOString());
    expect(t.sent().at(-1)).toEqual(['orderIssueReported', SELLER]);
    // Bildirim hakem kuyruğuna düşer (Faz 7c).
    const dispute = await t.db.dispute.findUnique({ where: { orderId: t.uuid(publicId) } });
    expect(dispute).toMatchObject({
      reason: 'ACCOUNT_RECOVERED',
      status: 'IN_ARBITRATION',
      escalation: 'ACCOUNT_RECOVERED',
    });

    const later = new Date(done.getTime() + 15 * DAY);
    expect((await t.timers.sweep('TR', later)).payoutsReleased).toBe(0);
    expect(await ledger.balance(t.db as never, account.sellerAvailable(SELLER))).toBe(0n);
    await expect(
      t.accounts.reportRecovery(t.as(BUYER), publicId, META, later),
    ).rejects.toMatchObject({ key: 'digital.errors.recoveryWindowClosed' });
  });

  it('48 saat sonra kontrol listesi olmadan otomatik onay; kazanç yine bekler', async () => {
    const t = await accountSetup();
    const publicId = await t.delivered();
    const deadline = (await t.order(t.uuid(publicId))).approveDeadline as Date;
    expect((await t.timers.sweep('TR', deadline)).autoApproved).toBe(1);
    const row = await t.order(t.uuid(publicId));
    expect(row.status).toBe('COMPLETED');
    expect(row.payoutReleaseAt).toEqual(new Date(deadline.getTime() + 14 * DAY));
    expect(await ledger.balance(t.db as never, account.sellerAvailable(SELLER))).toBe(0n);
  });

  describe('aracılı devir (Faz 6e)', () => {
    /** Ödenmiş aracılı sipariş. */
    async function paidMediated(key = 'key-account-01') {
      const t = await accountSetup('mediated');
      const created = await t.create(key, body);
      await t.pay(t.uuid(created.order.id));
      return { t, publicId: created.order.id };
    }

    it('satıcı bilgileri iletir: sipariş PAID kalır, alıcı göremez ve iptal edemez, süre 24 saat', async () => {
      const { t, publicId } = await paidMediated();
      expect((await t.orders.detail(t.as(SELLER), publicId)).actions).toEqual([
        'deliverAccount',
        'chat',
        'cancelledBySeller',
      ]);
      const at = new Date();
      const submitted = await t.accounts.deliver(t.as(SELLER), publicId, CREDENTIALS, META, at);
      expect(submitted.status).toBe('PAID');
      expect(submitted.digital).toMatchObject({
        mediated: true,
        accountSubmittedAt: at.toISOString(),
        mediationVerifiedAt: null,
        supportAssigned: false,
      });
      expect(submitted.deadlines).toMatchObject({
        ship: null,
        autoRefund: new Date(at.getTime() + 24 * 3_600_000).toISOString(),
      });
      await expect(t.accounts.reveal(t.as(BUYER), publicId, META)).rejects.toMatchObject({
        key: 'digital.errors.notDelivered',
      });
      await expect(
        t.orders.act(t.as(BUYER), publicId, 'cancel', META, new Date(at.getTime() + 3 * 3_600_000)),
      ).rejects.toMatchObject({ key: 'payment.errors.notYet' });

      // Doğrulanana kadar satıcı bilgileri düzeltebilir; süre uzamaz.
      await t.accounts.deliver(
        t.as(SELLER),
        publicId,
        { ...CREDENTIALS, password: 'Yeni!pass' },
        META,
      );
      const row = await t.order(t.uuid(publicId));
      expect(row.autoRefundAt).toEqual(new Date(at.getTime() + 24 * 3_600_000));
      const chat = await t.accounts.messages(t.as(BUYER), publicId);
      expect(chat.open).toBe(true);
      expect(chat.items.map((m) => m.systemCode)).toEqual(['accountUpdated', 'accountSubmitted']);

      // Süre dolunca doğrulanmamış sipariş iade edilir.
      const sweep = await t.timers.sweep('TR', new Date(at.getTime() + 24 * 3_600_000));
      expect(sweep.autoRefunded).toBe(1);
      expect((await t.order(t.uuid(publicId))).status).toBe('REFUNDED');
      expect((await t.account()).status).toBe('ACTIVE');
      await expect(t.accounts.send(t.as(BUYER), publicId, 'Merhaba')).rejects.toMatchObject({
        key: 'digital.errors.chatClosed',
      });
    });

    it('destek üstlenir, bilgileri görür (kayıtlı), doğrular; alıcıya açılır, kazanç bekler', async () => {
      const { t, publicId } = await paidMediated();
      const queue = await t.mediation.queue('TR', t.as(SUPPORT), 'open');
      expect(queue.items.map((o) => o.id)).toEqual([publicId]);
      expect(queue.items[0]?.actions).toEqual(['claim']);

      const claimed = await t.mediation.claim('TR', publicId, t.as(SUPPORT), META);
      expect(claimed.actions).toEqual(['release', 'chat', 'reject']);
      await expect(t.mediation.claim('TR', publicId, t.as(SUPPORT_2), META)).rejects.toMatchObject({
        key: 'digital.errors.alreadyClaimed',
      });
      expect((await t.mediation.queue('TR', t.as(SUPPORT), 'open')).items).toEqual([]);
      expect((await t.mediation.queue('TR', t.as(SUPPORT), 'mine')).items).toHaveLength(1);
      await expect(t.mediation.verify('TR', publicId, t.as(SUPPORT), META)).rejects.toMatchObject({
        key: 'digital.errors.accountNotSubmitted',
      });

      await t.accounts.deliver(t.as(SELLER), publicId, CREDENTIALS, META);
      await expect(
        t.mediation.account('TR', publicId, t.as(SUPPORT_2), META),
      ).rejects.toMatchObject({ key: 'digital.errors.notClaimed' });
      const shown = await t.mediation.account('TR', publicId, t.as(SUPPORT), META);
      expect(shown.account).toEqual(CREDENTIALS);
      const views = await t.db.digitalCodeView.findMany({ where: { orderId: t.uuid(publicId) } });
      expect(views.map((v) => v.userId)).toEqual([SUPPORT]);
      expect((await t.order(t.uuid(publicId))).codesViewedAt).toBeNull();
      const audits = await t.db.auditLog.findMany({ where: { targetId: t.uuid(publicId) } });
      expect(audits.map((a) => a.action)).toEqual([
        'support.order_claimed',
        'support.account_viewed',
      ]);

      // Üçlü sohbet: dolandırıcılık uyarısı, görevlinin iletisi taraflara bildirim.
      t.notifications.notifySafely.mockClear();
      const buyerMessage = await t.accounts.send(
        t.as(BUYER),
        publicId,
        'Parayı TR33 0006 1005 1978 6457 8413 26 hesabına göndereyim mi?',
      );
      expect(buyerMessage).toMatchObject({ side: 'BUYER', mine: true });
      expect(buyerMessage.warnings).toContain('iban');
      await t.mediation.send(
        'TR',
        publicId,
        t.as(SUPPORT),
        'Lütfen yalnızca Güvenli Öde kullanın.',
      );
      expect(t.sent()).toEqual([
        ['orderChatMessage', BUYER],
        ['orderChatMessage', SELLER],
      ]);
      expect(t.realtime.toUser).toHaveBeenCalledWith(
        encodeId('TR', SUPPORT),
        'order:message',
        expect.objectContaining({ orderId: publicId }),
      );
      await expect(
        t.mediation.send('TR', publicId, t.as(SUPPORT_2), 'Merhaba'),
      ).rejects.toMatchObject({ key: 'digital.errors.notClaimed' });

      const at = new Date();
      const verified = await t.mediation.verify('TR', publicId, t.as(SUPPORT), META, at);
      expect(verified.status).toBe('DELIVERED');
      const row = await t.order(t.uuid(publicId));
      expect(row.mediationVerifiedAt).toEqual(at);
      expect(row.approveDeadline).toEqual(new Date(at.getTime() + 48 * 3_600_000));
      expect((await t.account()).status).toBe('SOLD');
      expect(t.sent()).toContainEqual(['orderDelivered', BUYER]);
      const sellerChat = await t.accounts.messages(t.as(SELLER), publicId);
      expect(sellerChat.items[0]).toMatchObject({ systemCode: 'mediationVerified', side: null });
      expect(sellerChat.items.find((m) => m.side === 'BUYER')).toMatchObject({ mine: false });

      await t.completed(publicId, at);
      const done = await t.order(t.uuid(publicId));
      expect(done.status).toBe('COMPLETED');
      expect(done.payoutReleaseAt).toEqual(new Date(at.getTime() + 14 * DAY));
    });

    it('destek reddeder: gerekçe sohbette, sipariş iade, ilan yeniden yayında', async () => {
      const { t, publicId } = await paidMediated();
      await t.accounts.deliver(t.as(SELLER), publicId, CREDENTIALS, META);
      await t.mediation.claim('TR', publicId, t.as(SUPPORT), META);
      await expect(
        t.mediation.release('TR', publicId, t.as(SUPPORT_2), META),
      ).rejects.toMatchObject({ key: 'digital.errors.notClaimed' });
      const rejected = await t.mediation.reject(
        'TR',
        publicId,
        t.as(SUPPORT),
        'Hesap ilandaki rütbede değil.',
        META,
      );
      expect(rejected.status).toBe('REFUNDED');
      expect((await t.account()).status).toBe('ACTIVE');
      expect(t.commandsQueue.enqueue).toHaveBeenCalled();
      expect(t.sent()).toEqual(
        expect.arrayContaining([
          ['orderCancelled', BUYER],
          ['orderCancelled', SELLER],
        ]),
      );
      const chat = await t.accounts.messages(t.as(BUYER), publicId);
      expect(chat.open).toBe(false);
      expect(chat.items.slice(0, 2)).toMatchObject([
        { systemCode: 'mediationRejected' },
        { side: 'SUPPORT', body: 'Hesap ilandaki rütbede değil.' },
      ]);
    });

    it('aracısız siparişte sohbet yok; personel aracısız siparişi göremez', async () => {
      const t = await accountSetup('direct');
      const publicId = await t.delivered();
      expect((await t.orders.detail(t.as(BUYER), publicId)).actions).not.toContain('chat');
      await expect(t.accounts.messages(t.as(BUYER), publicId)).rejects.toMatchObject({
        key: 'digital.errors.notMediated',
      });
      await expect(t.mediation.detail('TR', publicId, t.as(SUPPORT))).rejects.toMatchObject({
        key: 'payment.errors.orderNotFound',
      });
    });
  });
});
