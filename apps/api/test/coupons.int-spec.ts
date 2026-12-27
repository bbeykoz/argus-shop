import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { account, ledger } from '../src/ledger/ledger.js';
import { OrderTransitions } from '../src/orders/order-transitions.service.js';
import { signedUp, staffSession, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Rakip 2 (ADR-0119): mağaza kuponunu satıcı, Argus kuponunu platformun komisyonu karşılar. Hak
 * siparişle ayrılır; siparişlerin hepsi iptal veya iade olursa geri döner.
 */
const TR = 'tr.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');
const DAY = 86_400_000;

let h: Harness;
const db = () => h.databases.db('TR');
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');
let keys = 0;

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function store(slug: string, name: string): Promise<{ id: string; token: string }> {
  const session = await signedUp(h, TR, `${slug}@example.com`);
  const id = uuid(session.user.id);
  await db().user.update({ where: { id }, data: { kycLevel: 3 } });
  await db().store.create({ data: { userId: id, slug, name } });
  await db().storeSubscription.create({
    data: {
      userId: id,
      plan: 'gallery',
      startsAt: new Date(Date.now() - DAY),
      endsAt: new Date(Date.now() + 30 * DAY),
      renewMonths: 1,
    },
  });
  await db().subMerchant.create({
    data: { userId: id, provider: 'dev', providerRef: `dev-sm-${id}`, status: 'ACTIVE' },
  });
  return { id, token: session.accessToken };
}

async function listing(sellerId: string, title: string, priceMinor: bigint, stock = 9) {
  const row = await db().listing.create({
    data: {
      id: randomUUID(),
      sellerId,
      categoryId: SHOES,
      status: 'ACTIVE',
      title,
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      priceMinor,
      currency: 'TRY',
      delivery: ['SHIPPING'],
      safePayment: true,
      stock,
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * DAY),
    },
  });
  return row.id;
}

async function address() {
  const place =
    (await db().place.findFirst({ where: { level: 2 } })) ??
    (await db().place.create({
      data: { id: randomUUID(), code: '34-test', level: 2, name: 'Kadıköy', nameLatin: 'Kadikoy' },
    }));
  return {
    kind: 'ADDRESS',
    fullName: 'Ali Veli',
    phone: '0532 765 43 21',
    placeId: place.id,
    line: 'Bahariye Cad. No: 5 D: 3',
    postalCode: '34710',
  };
}

const platformCoupon = (code: string, extra: object = {}) =>
  db().coupon.create({
    data: {
      code,
      source: 'PLATFORM',
      kind: 'FIXED',
      amountMinor: 5_000n,
      minBasketMinor: 100_000n,
      currency: 'TRY',
      startsAt: new Date(Date.now() - DAY),
      endsAt: new Date(Date.now() + 5 * DAY),
      ...extra,
    },
  });
const storeCoupon = (storeUserId: string, code: string, extra: object = {}) =>
  platformCoupon(code, { source: 'STORE', storeUserId, minBasketMinor: 0n, ...extra });

const buyer = (name = 'alici', phone = '+905321112233') =>
  withPhone(h, TR, `${name}@example.com`, phone);
const put = (session: Session, listingId: string) =>
  http()
    .put(`/v1/cart/items/${listingId}`)
    .set('Host', TR)
    .set(bearer(session.accessToken))
    .send({ quantity: 1 })
    .expect(204);
const cart = async (session: Session, coupon?: string) =>
  (
    await http()
      .get('/v1/cart')
      .query(coupon ? { coupon } : {})
      .set('Host', TR)
      .set(bearer(session.accessToken))
      .expect(200)
  ).body;
const checkout = async (session: Session, expectedTotalMinor: number, coupon?: string) =>
  http()
    .post('/v1/cart/checkout')
    .set('Host', TR)
    .set(bearer(session.accessToken))
    .set('Idempotency-Key', `coupon-key-${(keys += 1)}`)
    .send({ address: await address(), expectedTotalMinor, ...(coupon ? { coupon } : {}) });
const pay = (redirectUrl: string) =>
  http()
    .post(`/v1/dev/payments/${redirectUrl.split('/').at(-1)!}/complete`)
    .send({ outcome: 'success' })
    .expect(200);
const cancelBySeller = (order: { id: string; sellerId: string }) =>
  h.app.get(OrderTransitions).apply('TR', order.id, 'cancelledBySeller', {
    actor: 'SELLER',
    actorId: order.sellerId,
  });

describe('sepette kupon', () => {
  it('mağaza kuponu yalnızca o mağazanın ürününü ucuzlatır, komisyon indirimli fiyattandır', async () => {
    const [a, b] = [await store('ayse-butik', 'Ayşe Butik'), await store('can-spor', 'Can Spor')];
    const alice = await buyer();
    await put(alice, await listing(a.id, 'Siyah deri bot', 200_000n));
    await put(alice, await listing(b.id, 'Koşu ayakkabısı', 100_000n));
    await storeCoupon(a.id, 'AYSE20', { kind: 'PERCENT', amountMinor: null, percentBps: 2_000 });

    const plain = await cart(alice);
    expect(plain.coupon).toBeNull();
    expect(plain.stores[0].coupons).toMatchObject([{ code: 'AYSE20', percentBps: 2_000 }]);
    // Boşluk, tire ve küçük harf fark etmez.
    const body = await cart(alice, 'ayse-20');
    expect(body.coupon).toEqual({
      code: 'AYSE20',
      discount: { amountMinor: 40_000, currency: 'TRY' },
      error: null,
      missing: null,
    });
    expect(body.totals.items).toEqual(plain.totals.items);
    expect(body.totals.discount.amountMinor).toBe(40_000);
    expect(body.totals.total.amountMinor).toBeLessThan(plain.totals.total.amountMinor);

    // Kuponsuz toplamla kuponlu istek: sipariş açılmaz.
    const stale = await checkout(alice, plain.totals.total.amountMinor, 'AYSE20');
    expect(stale.body.code).toBe('payment.errors.cartChanged');
    expect(await db().couponRedemption.count()).toBe(0);

    const placed = await checkout(alice, body.totals.total.amountMinor, 'AYSE20');
    expect(placed.status).toBe(201);
    await pay(placed.body.checkout.redirectUrl);
    const orders = await db().order.findMany();
    const mine = orders.find((o) => o.sellerId === a.id)!;
    const other = orders.find((o) => o.sellerId === b.id)!;
    expect(mine).toMatchObject({
      status: 'PAID',
      itemMinor: 160_000n,
      discountMinor: 40_000n,
      discountSource: 'STORE',
    });
    expect(mine.sellerNetMinor).toBe(
      160_000n - mine.sellerCommissionMinor - mine.sellerShippingMinor,
    );
    expect(mine.couponRedemptionId).not.toBeNull();
    expect(other).toMatchObject({
      discountMinor: 0n,
      discountSource: null,
      couponRedemptionId: null,
    });
    // Emanete yalnızca alıcının ödediği girer.
    expect(await ledger.balance(db(), account.escrow)).toBe(BigInt(body.totals.total.amountMinor));
    expect(await ledger.trialBalance(db())).toBe(0n);

    await put(alice, await listing(a.id, 'Kahverengi bot', 200_000n));
    expect((await cart(alice, 'AYSE20')).coupon.error).toBe('payment.errors.couponUsed');
  });

  it('Argus kuponu komisyondan karşılanır: satıcının kazancı değişmez', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    const alice = await buyer();
    await put(alice, await listing(a.id, 'Siyah deri bot', 200_000n));
    await platformCoupon('ARGUS50');
    const plain = await cart(alice);
    const body = await cart(alice, 'ARGUS50');
    const [before, after] = [plain, body].map((c) => c.stores[0].items[0].amounts);
    expect(after.sellerNet).toEqual(before.sellerNet);
    expect(before.sellerCommission.amountMinor - after.sellerCommission.amountMinor).toBe(5_000);
    expect(before.buyerTotal.amountMinor - after.buyerTotal.amountMinor).toBe(5_000);
  });

  it('geçmeyen kuponun nedeni ve eksik tutarı söylenir, tutarlar değişmez', async () => {
    const [a, b] = [await store('ayse-butik', 'Ayşe Butik'), await store('can-spor', 'Can Spor')];
    const alice = await buyer();
    await put(alice, await listing(a.id, 'Siyah deri bot', 60_000n));
    await platformCoupon('ARGUS50');
    await platformCoupon('ARGUSESKI', { endsAt: new Date(Date.now() - DAY) });
    await platformCoupon('ARGUSOZEL', { ownerId: b.id });
    await storeCoupon(b.id, 'CAN10');
    const plain = await cart(alice);
    const small = await cart(alice, 'ARGUS50');
    expect(small.coupon).toMatchObject({
      error: 'payment.errors.couponMinBasket',
      missing: { amountMinor: 40_000, currency: 'TRY' },
    });
    expect(small.totals).toEqual(plain.totals);
    for (const [code, error] of [
      ['ARGUSESKI', 'couponExpired'],
      ['ARGUSOZEL', 'couponNotFound'],
      ['YOKBOYLE', 'couponNotFound'],
      ['CAN10', 'couponOtherStore'],
    ]) {
      expect((await cart(alice, code)).coupon.error, code).toBe(`payment.errors.${error}`);
    }
    const res = await checkout(alice, plain.totals.total.amountMinor, 'CAN10');
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('payment.errors.couponOtherStore');
    expect(await db().order.count()).toBe(0);
  });

  it('son hakkı aynı anda isteyen iki alıcıdan biri alır', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    const boot = await listing(a.id, 'Siyah deri bot', 200_000n);
    const [alice, bob] = [await buyer(), await buyer('bob', '+905321112244')];
    await put(alice, boot);
    await put(bob, boot);
    await storeCoupon(a.id, 'SONBIR', { usageLimit: 1 });
    const total = (await cart(alice, 'SONBIR')).totals.total.amountMinor;
    const results = await Promise.all([
      checkout(alice, total, 'SONBIR'),
      checkout(bob, total, 'SONBIR'),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(results.find((r) => r.status === 409)!.body.code).toBe('payment.errors.couponSoldOut');
    expect(await db().order.count()).toBe(1);
    expect(await db().couponRedemption.count()).toBe(1);
  });
});

describe('kupon hakkının dönmesi', () => {
  it('ödenmeyen sepetten vazgeçince hak döner; kişiye özel kupon uzar', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    const alice = await buyer();
    await put(alice, await listing(a.id, 'Siyah deri bot', 200_000n));
    const coupon = await platformCoupon('ARGUSDAVET1', { ownerId: uuid(alice.user.id) });
    const { totals } = await cart(alice, coupon.code);
    const placed = await checkout(alice, totals.total.amountMinor, coupon.code);
    expect(placed.status).toBe(201);
    await http()
      .post(`/v1/checkouts/${placed.body.group.id}/cancel`)
      .set('Host', TR)
      .set(bearer(alice.accessToken))
      .expect(200);
    expect(await db().couponRedemption.findMany()).toMatchObject([{ status: 'RELEASED' }]);
    const after = await db().coupon.findUniqueOrThrow({ where: { id: coupon.id } });
    expect(after.endsAt.getTime()).toBeGreaterThan(Date.now() + 13 * DAY);
    expect((await cart(alice, coupon.code)).coupon.error).toBeNull();
  });

  it('bir hak iki siparişi kapsıyorsa ikisi de iptal olmadan dönmez', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    const alice = await buyer();
    await put(alice, await listing(a.id, 'Siyah deri bot', 200_000n));
    await put(alice, await listing(a.id, 'Koşu ayakkabısı', 100_000n));
    await storeCoupon(a.id, 'IKILI');
    const { totals } = await cart(alice, 'IKILI');
    const placed = await checkout(alice, totals.total.amountMinor, 'IKILI');
    await pay(placed.body.checkout.redirectUrl);
    const orders = await db().order.findMany();
    expect(orders.reduce((sum, o) => sum + o.discountMinor, 0n)).toBe(5_000n);
    await cancelBySeller(orders[0]!);
    expect(await db().couponRedemption.findFirstOrThrow()).toMatchObject({ status: 'ACTIVE' });
    await cancelBySeller(orders[1]!);
    expect(await db().couponRedemption.findFirstOrThrow()).toMatchObject({ status: 'RELEASED' });
    expect(await ledger.trialBalance(db())).toBe(0n);
  });
});

describe('tek üründe kupon', () => {
  const quote = (session: Session, body: object) =>
    http().post('/v1/orders/quote').set('Host', TR).set(bearer(session.accessToken)).send(body);

  it('önizleme nedeni söyler, sipariş kuponla açılır', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    const alice = await buyer();
    const listingId = await listing(a.id, 'Siyah deri bot', 200_000n);
    await storeCoupon(a.id, 'AYSE50');
    const target = { listingId, fulfillment: 'SHIPPING' };
    const bad = await quote(alice, { ...target, coupon: 'YOKBOYLE' }).expect(200);
    expect(bad.body.coupon.error).toBe('payment.errors.couponNotFound');
    expect(bad.body.amounts.discount.amountMinor).toBe(0);
    const good = await quote(alice, { ...target, coupon: 'ayse50' }).expect(200);
    expect(good.body.amounts).toMatchObject({
      item: { amountMinor: 195_000 },
      discount: { amountMinor: 5_000 },
      discountSource: 'STORE',
    });
    const order = (coupon: string, key: string) =>
      address().then((to) =>
        http()
          .post('/v1/orders')
          .set('Host', TR)
          .set(bearer(alice.accessToken))
          .set('Idempotency-Key', key)
          .send({ ...target, coupon, address: to }),
      );
    expect((await order('YOKBOYLE', 'single-key-1')).status).toBe(409);
    const placed = await order('AYSE50', 'single-key-2');
    expect(placed.status).toBe(201);
    expect(placed.body.order.amounts.buyerTotal).toEqual(good.body.amounts.buyerTotal);
    expect(await db().couponRedemption.count({ where: { status: 'ACTIVE' } })).toBe(1);
  });
});

describe('kupon yönetimi', () => {
  const create = (token: string, body: object, path = '/v1/me/coupons') =>
    http().post(path).set('Host', TR).set(bearer(token)).send(body);
  const fixed = { code: 'AYSE50', kind: 'FIXED', amountMinor: 5_000, minBasketMinor: 50_000 };

  it('mağaza kuponu: kurallar, sayı sınırı, kapatma ve herkese açık liste', async () => {
    const [a, b] = [await store('ayse-butik', 'Ayşe Butik'), await store('can-spor', 'Can Spor')];
    const made = await create(a.token, { ...fixed, code: 'ayse 50', days: 10 }).expect(201);
    expect(made.body).toMatchObject({ code: 'AYSE50', state: 'ACTIVE', used: 0, listed: true });
    await create(a.token, { ...fixed, code: 'GIZLI50', days: 10, listed: false }).expect(201);

    const field = async (body: object) =>
      (await create(a.token, { ...fixed, days: 10, ...body }).expect(400)).body.fields?.[0]?.field;
    expect(await field({ code: 'ARGUSX' })).toBe('code');
    expect(await field({ code: 'a!' })).toBe('code');
    expect(await field({ days: 91 })).toBe('days');
    // Yazan tutar her zaman düşmeli: alt sınır, indirimin %70 payını karşılamıyor.
    expect(await field({ code: 'BUYUK', amountMinor: 50_000 })).toBe('minBasketMinor');
    const percent = { code: 'COKYUZDE', kind: 'PERCENT', percentBps: 8_000, days: 10 };
    expect((await create(a.token, percent).expect(400)).body.fields[0].field).toBe('percentBps');
    expect((await create(b.token, { ...fixed, days: 10 }).expect(409)).body.code).toBe(
      'payment.errors.couponCodeTaken',
    );

    const open = async (query: object) =>
      (await http().get('/v1/coupons').query(query).set('Host', TR).expect(200)).body.items.map(
        (c: { code: string }) => c.code,
      );
    expect(await open({ store: 'ayse-butik' })).toEqual(['AYSE50']);
    expect(await open({ store: 'yok' })).toEqual([]);
    expect(await open({ store: 'can-spor' })).toEqual([]);

    const disable = (token: string) =>
      http().post(`/v1/me/coupons/${made.body.id}/disable`).set('Host', TR).set(bearer(token));
    await disable(b.token).expect(404);
    expect((await disable(a.token).expect(200)).body.state).toBe('DISABLED');
    expect(await open({ store: 'ayse-butik' })).toEqual([]);

    // Biri kapalı, biri açık: sınıra kadar 9 tane daha açılır.
    for (let i = 0; i < 9; i += 1) await storeCoupon(a.id, `DOLU${i}`);
    const full = await create(a.token, { ...fixed, code: 'FAZLA', days: 10 }).expect(409);
    expect(full.body.code).toBe('payment.errors.couponLimit');
    const list = await http().get('/v1/me/coupons').set('Host', TR).set(bearer(a.token));
    expect(list.body.items).toHaveLength(11);
    expect(list.body.limits).toEqual({ maxActive: 10, maxShareBps: 7_000, maxDays: 90 });
  });

  it('mağazası olmayan kupon açamaz', async () => {
    const plain = await signedUp(h, TR, 'bireysel@example.com');
    await create(plain.accessToken, { ...fixed, days: 10 }).expect(403);
    await db().user.update({ where: { id: uuid(plain.user.id) }, data: { kycLevel: 3 } });
    const res = await create(plain.accessToken, { ...fixed, days: 10 }).expect(409);
    expect(res.body.code).toBe('payment.errors.couponStoreInactive');
  });

  it('kuponlarım: kişiye özel, Argus ve takip edilen mağazanın kuponu; kullanılan görünmez', async () => {
    const [a, b] = [await store('ayse-butik', 'Ayşe Butik'), await store('can-spor', 'Can Spor')];
    const alice = await buyer();
    const me = uuid(alice.user.id);
    await platformCoupon('ARGUSACIK');
    await platformCoupon('ARGUSBENIM', { ownerId: me, endsAt: new Date(Date.now() + 40 * DAY) });
    await platformCoupon('ARGUSBASKA', { ownerId: a.id });
    await storeCoupon(a.id, 'TAKIP10');
    await storeCoupon(b.id, 'TAKIPSIZ');
    const used = await platformCoupon('ARGUSBITTI');
    await db().couponRedemption.create({
      data: { couponId: used.id, buyerId: me, discountMinor: 5_000n },
    });
    await db().storeFollow.create({ data: { userId: me, storeUserId: a.id } });
    const res = await http()
      .get('/v1/coupons/mine')
      .set('Host', TR)
      .set(bearer(alice.accessToken))
      .expect(200);
    const codes = res.body.items.map((c: { code: string }) => c.code);
    expect(codes[0]).toBe('ARGUSBENIM');
    expect([...codes].sort()).toEqual(['ARGUSACIK', 'ARGUSBENIM', 'TAKIP10']);
    await http().get('/v1/coupons/mine').set('Host', TR).expect(401);
  });

  it('finans ekibi Argus kuponu açar ve kapatır; diğer roller göremez', async () => {
    const finance = await staffSession(h, 'finans@example.com', ['FINANCE'], ['TR']);
    const support = await staffSession(h, 'destek@example.com', ['SUPPORT'], ['TR']);
    const path = '/v1/admin/tr/coupons';
    await http().get(path).set(bearer(support)).expect(403);
    const body = { ...fixed, days: 10 };
    const wrong = await create(finance, { ...body, code: 'YILBASI' }, path).expect(400);
    expect(wrong.body.fields[0].field).toBe('code');
    const made = await create(finance, { ...body, code: 'ARGUSYIL' }, path).expect(201);
    expect(made.body).toMatchObject({ source: 'PLATFORM', state: 'ACTIVE', store: null });
    const list = await http().get(path).query({ source: 'PLATFORM' }).set(bearer(finance));
    expect(list.body.items).toHaveLength(1);
    const off = await http().post(`${path}/${made.body.id}/disable`).set(bearer(finance));
    expect(off.body.state).toBe('DISABLED');
    const actions = (await db().auditLog.findMany()).map((row) => row.action);
    expect(actions).toEqual(expect.arrayContaining(['coupon.created', 'coupon.disabled']));
  });
});
