import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { account, ledger } from '../src/ledger/ledger.js';
import { signedUp, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * ADR-0144: mağazanın çoklu alım kampanyası sepette ve tek üründe kendiliğinden uygulanır. İndirimi
 * mağaza karşılar; mağaza kuponu aynı ürüne geçmez, Argus kuponu geçer.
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

async function listing(sellerId: string, title: string, priceMinor: bigint) {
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
      stock: 9,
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

const open = (token: string, body: object) =>
  http().post('/v1/me/multi-buy').set('Host', TR).set(bearer(token)).send(body);
const THREE_FOR_TWO = { kind: 'BUY_PAY', minQuantity: 3, payQuantity: 2, days: 30 };
const buyer = () => withPhone(h, TR, 'alici@example.com', '+905321112233');
const put = (session: Session, listingId: string, quantity = 1) =>
  http()
    .put(`/v1/cart/items/${listingId}`)
    .set('Host', TR)
    .set(bearer(session.accessToken))
    .send({ quantity })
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
const checkout = async (session: Session, expectedTotalMinor: number) =>
  http()
    .post('/v1/cart/checkout')
    .set('Host', TR)
    .set(bearer(session.accessToken))
    .set('Idempotency-Key', `multi-buy-key-${(keys += 1)}`)
    .send({ address: await address(), expectedTotalMinor });

describe('mağaza paneli', () => {
  it('sınırları aşan kampanya açılmaz, alan adıyla söylenir', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    for (const [body, field] of [
      [{ ...THREE_FOR_TWO, payQuantity: 3 }, 'payQuantity'],
      [{ ...THREE_FOR_TWO, payQuantity: 1 }, 'payQuantity'],
      [{ kind: 'QUANTITY', minQuantity: 3, percentBps: 6_000, days: 30 }, 'percentBps'],
      [{ ...THREE_FOR_TWO, minQuantity: 40, payQuantity: 39 }, 'minQuantity'],
      [{ ...THREE_FOR_TWO, days: 200 }, 'days'],
      [{ ...THREE_FOR_TWO, categoryKey: 'yok.boyle' }, 'categoryKey'],
    ] as const) {
      const res = await open(a.token, body);
      expect(res.status, field).toBe(400);
      expect(res.body.fields[0].field).toBe(field);
    }
    expect(await db().multiBuy.count()).toBe(0);
  });

  it('en çok üç açık kampanya; kapatınca yeri açılır, başkası kapatamaz', async () => {
    const [a, b] = [await store('ayse-butik', 'Ayşe Butik'), await store('can-spor', 'Can Spor')];
    await listing(a.id, 'Siyah deri bot', 30_000n);
    const first = await open(a.token, { ...THREE_FOR_TWO, categoryKey: 'fashion.shoes' });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({
      state: 'ACTIVE',
      sold: 0,
      category: { key: 'fashion.shoes', name: 'Ayakkabı' },
    });
    const results = await Promise.all(
      [1, 2, 3].map(() => open(a.token, { ...THREE_FOR_TWO, categoryKey: null })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([201, 201, 409]);
    expect(results.find((r) => r.status === 409)!.body.code).toBe('payment.errors.multiBuyLimit');
    const close = (token: string) =>
      http()
        .post(`/v1/me/multi-buy/${first.body.id}/disable`)
        .set('Host', TR)
        .set(bearer(token))
        .expect(token === a.token ? 200 : 404);
    await close(b.token);
    expect((await close(a.token)).body.state).toBe('DISABLED');
    await open(a.token, THREE_FOR_TWO).expect(201);
    const mine = await http().get('/v1/me/multi-buy').set('Host', TR).set(bearer(a.token));
    expect(mine.body.items).toHaveLength(4);
    expect(mine.body.products).toBe(1);
    expect(mine.body.categories).toContainEqual({ key: 'fashion', name: 'Moda', products: 1 });
    expect(mine.body.samples).toMatchObject([{ title: 'Siyah deri bot' }]);
    const shown = await http().get('/v1/multi-buy?store=ayse-butik').set('Host', TR).expect(200);
    expect(shown.body.items).toHaveLength(3);
  });

  it('mağazalar rafında yalnızca yeterli ürünü olan kampanyalar', async () => {
    const [a, b] = [await store('ayse-butik', 'Ayşe Butik'), await store('can-spor', 'Can Spor')];
    for (const title of ['Bot', 'Çizme', 'Terlik']) await listing(a.id, title, 30_000n);
    await listing(b.id, 'Koşu ayakkabısı', 30_000n);
    await open(a.token, THREE_FOR_TWO).expect(201);
    await open(b.token, THREE_FOR_TWO).expect(201);
    const { body } = await http().get('/v1/multi-buy/shelf').set('Host', TR).expect(200);
    expect(body.items).toMatchObject([{ kind: 'BUY_PAY', store: { slug: 'ayse-butik' } }]);
    expect(body.items[0].products).toHaveLength(3);
  });
});

describe('sepette', () => {
  it('üçüncü üründe en ucuzu bedava: sipariş, defter ve panel aynı tutarı görür', async () => {
    const [a, b] = [await store('ayse-butik', 'Ayşe Butik'), await store('can-spor', 'Can Spor')];
    await open(a.token, THREE_FOR_TWO).expect(201);
    const alice = await buyer();
    await put(alice, await listing(a.id, 'Siyah deri bot', 300_000n));
    await put(alice, await listing(a.id, 'Kahverengi bot', 200_000n));
    await put(alice, await listing(b.id, 'Koşu ayakkabısı', 50_000n));
    const waiting = await cart(alice);
    expect(waiting.stores.find((s: { slug: string }) => s.slug === 'ayse-butik').multiBuys).toEqual(
      [
        expect.objectContaining({
          units: 2,
          missing: 1,
          discount: { amountMinor: 0, currency: 'TRY' },
        }),
      ],
    );
    expect(waiting.totals.multiBuy.amountMinor).toBe(0);

    await put(alice, await listing(a.id, 'Terlik', 100_000n));
    const body = await cart(alice);
    expect(body.totals).toMatchObject({
      items: { amountMinor: 650_000 },
      multiBuy: { amountMinor: 100_000 },
      discount: { amountMinor: 0 },
    });
    // Eski sekmedeki toplamla istek: hiçbir şey açılmaz.
    const stale = await checkout(alice, body.totals.total.amountMinor + 100_000);
    expect(stale.body.code).toBe('payment.errors.cartChanged');

    const placed = await checkout(alice, body.totals.total.amountMinor);
    expect(placed.status).toBe(201);
    await http()
      .post(`/v1/dev/payments/${placed.body.checkout.redirectUrl.split('/').at(-1)!}/complete`)
      .send({ outcome: 'success' })
      .expect(200);
    const orders = await db().order.findMany({ where: { sellerId: a.id } });
    expect(orders.reduce((sum, o) => sum + o.multiBuyMinor, 0n)).toBe(100_000n);
    // Bedava ürünün tutarı üçüne yayılır: hiçbir sipariş sıfır tutarlı değil.
    for (const order of orders) {
      expect(order.multiBuyId).not.toBeNull();
      expect(order.multiBuyMinor).toBeGreaterThan(0n);
      expect(order.sellerNetMinor).toBe(
        order.itemMinor - order.sellerCommissionMinor - order.sellerShippingMinor,
      );
    }
    const other = await db().order.findFirstOrThrow({ where: { sellerId: b.id } });
    expect(other).toMatchObject({ multiBuyMinor: 0n, multiBuyId: null });
    expect(await ledger.balance(db(), account.escrow)).toBe(BigInt(body.totals.total.amountMinor));
    expect(await ledger.trialBalance(db())).toBe(0n);

    const panel = await http().get('/v1/me/multi-buy').set('Host', TR).set(bearer(a.token));
    expect(panel.body.items[0]).toMatchObject({
      sold: 3,
      given: { amountMinor: 100_000 },
      revenue: { amountMinor: 500_000 },
    });
  });

  it('girişsiz sepette de görünür', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    await open(a.token, THREE_FOR_TWO).expect(201);
    const listingId = await listing(a.id, 'Siyah deri bot', 100_000n);
    const { body } = await http()
      .post('/v1/cart/preview')
      .set('Host', TR)
      .send({ items: [{ listingId, quantity: 3 }] });
    expect(body.totals.multiBuy.amountMinor).toBe(100_000);
  });

  it('mağaza kuponu indirimli ürüne geçmez, Argus kuponu geçer', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    await open(a.token, THREE_FOR_TWO).expect(201);
    const alice = await buyer();
    await put(alice, await listing(a.id, 'Siyah deri bot', 100_000n), 3);
    const coupon = (code: string, extra: object) =>
      db().coupon.create({
        data: {
          code,
          source: 'PLATFORM',
          kind: 'FIXED',
          amountMinor: 5_000n,
          currency: 'TRY',
          startsAt: new Date(Date.now() - DAY),
          endsAt: new Date(Date.now() + DAY),
          ...extra,
        },
      });
    await coupon('AYSE50', { source: 'STORE', storeUserId: a.id });
    await coupon('ARGUS50', {});
    const plain = await cart(alice);
    const store50 = await cart(alice, 'AYSE50');
    expect(store50.coupon.error).toBe('payment.errors.couponNotWithMultiBuy');
    expect(store50.totals).toEqual(plain.totals);
    const argus = await cart(alice, 'ARGUS50');
    expect(argus.totals).toMatchObject({
      multiBuy: { amountMinor: 100_000 },
      discount: { amountMinor: 5_000 },
    });
  });
});

describe('tek üründe', () => {
  it('yeterli adette önizleme de sipariş de indirimli', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    await open(a.token, { kind: 'QUANTITY', minQuantity: 2, percentBps: 1_000, days: 7 }).expect(
      201,
    );
    const alice = await buyer();
    const listingId = await listing(a.id, 'Siyah deri bot', 100_000n);
    const target = { listingId, fulfillment: 'SHIPPING' };
    const quote = async (quantity: number) =>
      (
        await http()
          .post('/v1/orders/quote')
          .set('Host', TR)
          .set(bearer(alice.accessToken))
          .send({ ...target, quantity })
          .expect(200)
      ).body;
    expect((await quote(1)).multiBuys).toMatchObject([{ missing: 1, units: 1 }]);
    expect((await quote(2)).amounts).toMatchObject({
      item: { amountMinor: 180_000 },
      multiBuy: { amountMinor: 20_000 },
    });
    const placed = await http()
      .post('/v1/orders')
      .set('Host', TR)
      .set(bearer(alice.accessToken))
      .set('Idempotency-Key', 'multi-buy-single-1')
      .send({ ...target, quantity: 2, address: await address() });
    expect(placed.status).toBe(201);
    expect(placed.body.order.amounts.multiBuy.amountMinor).toBe(20_000);
  });
});
