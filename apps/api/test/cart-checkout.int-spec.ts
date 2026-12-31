import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { account, ledger } from '../src/ledger/ledger.js';
import { OrderTimersService } from '../src/orders/order-timers.service.js';
import { signedUp, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Giydirme d2 (ADR-0100): sepet yalnızca mağaza ürünlerini alır; farklı mağazaların ürünleri tek
 * ödemeyle ödenir, her ürün ayrı sipariş ve ayrı emanet kaydı olur.
 */
const TR = 'tr.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');
const EPIN = stableId('category:digital.epin');
const DAY = 86_400_000;
/** Sorgu sayımı için sürücü (tip paketi kurulu değil; yalnızca `query` izlenir). */
const { Client: PgClient } = createRequire(import.meta.url)('pg') as {
  Client: { prototype: { query: (...args: unknown[]) => unknown } };
};

let h: Harness;
const db = () => h.databases.db('TR');
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');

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

/** Etkin abonelikli, kuruluş kaydı tamam mağaza (doğrudan veritabanında). */
async function store(slug: string, name: string, endsIn = 30 * DAY): Promise<string> {
  const session = await signedUp(h, TR, `${slug}@example.com`);
  const id = uuid(session.user.id);
  await db().store.create({ data: { userId: id, slug, name } });
  await db().storeSubscription.create({
    data: {
      userId: id,
      plan: 'gallery',
      startsAt: new Date(Date.now() - DAY),
      endsAt: new Date(Date.now() + endsIn),
      renewMonths: 1,
    },
  });
  await db().subMerchant.create({
    data: { userId: id, provider: 'dev', providerRef: `dev-sm-${id}`, status: 'ACTIVE' },
  });
  return id;
}

async function listing(sellerId: string, title: string, priceMinor: bigint, extra: object = {}) {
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
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * DAY),
      ...extra,
    },
  });
  return row.id;
}

const epin = (sellerId: string) =>
  listing(sellerId, 'Valorant 1000 VP', 25_000n, {
    categoryId: EPIN,
    delivery: ['DIGITAL'],
    attributes: { deliveryType: 'instant', game: 'valorant', denomination: '1000 VP' },
  });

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

const buyer = () => withPhone(h, TR, 'alici@example.com', '+905321112233');
const put = (session: Session, listingId: string, quantity = 1) =>
  http().put(`/v1/cart/items/${listingId}`).set('Host', TR).set(bearer(session)).send({ quantity });
const cart = async (session: Session) =>
  (await http().get('/v1/cart').set('Host', TR).set(bearer(session)).expect(200)).body;
const checkout = (session: Session, key: string, body: object) =>
  http()
    .post('/v1/cart/checkout')
    .set('Host', TR)
    .set(bearer(session))
    .set('Idempotency-Key', key)
    .send(body);
const complete = (redirectUrl: string, outcome: 'success' | 'failure' = 'success') =>
  http()
    .post(`/v1/dev/payments/${redirectUrl.split('/').at(-1)!}/complete`)
    .send({ outcome })
    .expect(200);
const statusOf = async (listingId: string) =>
  (await db().listing.findUniqueOrThrow({ where: { id: listingId } })).status;

/** İki mağaza, iki ürün, alıcının sepeti dolu. */
async function filledCart() {
  const [a, b] = [await store('ayse-butik', 'Ayşe Butik'), await store('can-spor', 'Can Spor')];
  const boot = await listing(a, 'Siyah deri bot', 250_000n);
  const shoe = await listing(b, 'Koşu ayakkabısı', 110_000n);
  const alice = await buyer();
  await put(alice, boot).expect(204);
  await put(alice, shoe).expect(204);
  return { a, b, boot, shoe, alice };
}

describe('sepet', () => {
  it('ekleme ve çıkarma idempotent; sepet mağazaya göre gruplu ve tutarlı', async () => {
    const { boot, shoe, alice } = await filledCart();
    await put(alice, boot).expect(204);
    const body = await cart(alice);
    expect(body).toMatchObject({ count: 2, maxItems: 20, needsAddress: true, unavailable: [] });
    expect(body.pending).toEqual([]);
    expect(body.stores.map((s: { slug: string }) => s.slug)).toEqual(['ayse-butik', 'can-spor']);
    expect(body.stores[0].items[0]).toMatchObject({
      listingId: boot,
      title: 'Siyah deri bot',
      quantity: 1,
      maxQuantity: 1,
      fulfillment: 'SHIPPING',
      price: { amountMinor: 250_000, currency: 'TRY' },
      addedPrice: { amountMinor: 250_000, currency: 'TRY' },
      reason: null,
    });
    const lines = body.stores.flatMap((s: { items: unknown[] }) => s.items);
    const total = lines.reduce(
      (sum: number, l: { amounts: { buyerTotal: { amountMinor: number } } }) =>
        sum + l.amounts.buyerTotal.amountMinor,
      0,
    );
    expect(body.totals.total).toEqual({ amountMinor: total, currency: 'TRY' });
    expect(body.totals.items.amountMinor).toBe(360_000);

    const count = () => http().get('/v1/cart/count').set('Host', TR).set(bearer(alice));
    expect((await count().expect(200)).body).toMatchObject({ count: 2 });
    for (let i = 0; i < 2; i += 1) {
      await http().delete(`/v1/cart/items/${shoe}`).set('Host', TR).set(bearer(alice)).expect(204);
    }
    expect((await count().expect(200)).body).toEqual({
      count: 1,
      listingIds: [boot],
      refs: [boot],
    });
    await http().get('/v1/cart').set('Host', TR).expect(401);
  });

  it('mağaza dışı, aboneliği bitmiş, kendi ürünü, adet ve sınır denetlenir', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    const boot = await listing(a, 'Siyah deri bot', 250_000n);
    const plain = await signedUp(h, TR, 'bireysel@example.com');
    const single = await listing(uuid(plain.user.id), 'Kullanılmış mont', 90_000n);
    const closed = await store('kapali', 'Kapalı Mağaza', -DAY);
    const old = await listing(closed, 'Eski ürün', 90_000n);
    const alice = await buyer();
    for (const id of [single, old]) {
      expect((await put(alice, id).expect(409)).body.code).toBe('payment.errors.cartNotEligible');
    }
    await put(alice, randomUUID()).expect(409);
    await put(alice, 'bozuk').expect(400);
    await put(alice, boot, 2).expect(400);
    const mine = await listing(uuid(alice.user.id), 'Kendi ürünüm', 50_000n);
    expect((await put(alice, mine).expect(409)).body.code).toBe('payment.errors.ownListing');

    for (let i = 0; i < 20; i += 1) {
      const id = await listing(a, `Ürün ${i}`, 50_000n);
      await db().cartItem.create({
        data: { userId: uuid(alice.user.id), listingId: id, addedPriceMinor: 50_000n },
      });
    }
    const full = await put(alice, boot).set('Accept-Language', 'tr').expect(409);
    expect(full.body.code).toBe('payment.errors.cartFull');
    expect(full.body.message).toContain('20');
  });

  it('sepet sayfasının sorgu sayısı ürün sayısıyla artmaz', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    const b = await store('can-spor', 'Can Spor');
    const alice = await buyer();
    const fill = async (count: number) => {
      for (let i = 0; i < count; i += 1) {
        const listingId = await listing(i % 2 ? a : b, `Ürün ${i}`, 50_000n, { stock: 3 });
        await db().cartItem.create({
          data: { userId: uuid(alice.user.id), listingId, addedPriceMinor: 50_000n, quantity: 2 },
        });
      }
    };
    const query = vi.spyOn(PgClient.prototype, 'query');
    const queries = async () => {
      query.mockClear();
      const body = await cart(alice);
      expect(body.unavailable).toEqual([]);
      return query.mock.calls.length;
    };
    try {
      await fill(2);
      await queries(); // Kategori ve ücret önbelleği dolar.
      const two = await queries();
      await fill(18);
      expect((await cart(alice)).count).toBe(20);
      const twenty = await queries();
      expect(two).toBeGreaterThan(0);
      expect(twenty).toBe(two);
    } finally {
      query.mockRestore();
    }
  });

  it('eski sekmeden ekleme adedi düşürmez, üstüne ekler ve sınırda durur', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    const shirt = await listing(a, 'Pamuklu tişört', 30_000n, { stock: 5 });
    const boot = await listing(a, 'Siyah deri bot', 250_000n);
    const alice = await buyer();
    const add = (listingId: string, quantity = 1) =>
      http()
        .post(`/v1/cart/items/${listingId}`)
        .set('Host', TR)
        .set(bearer(alice))
        .send({ quantity });
    await put(alice, shirt, 3).expect(204);
    expect((await add(shirt).expect(200)).body).toEqual({ count: 1, quantity: 4 });
    expect((await add(shirt, 3).expect(200)).body).toEqual({ count: 1, quantity: 5 });
    expect((await add(boot).expect(200)).body).toEqual({ count: 2, quantity: 1 });
    expect((await add(boot).expect(200)).body).toEqual({ count: 2, quantity: 1 });
    expect((await add(shirt, 6).expect(409)).body.code).toBe('digital.errors.outOfStock');
    // Sepet sayfasında seçilen adet olduğu gibi yazılır.
    await put(alice, shirt, 2).expect(204);
    expect((await cart(alice)).stores[0].items[0].quantity).toBe(2);
  });

  it('aynı anda gelen eklemelerin hepsi sayılır', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    const shirt = await listing(a, 'Pamuklu tişört', 30_000n, { stock: 9 });
    const alice = await buyer();
    await put(alice, shirt).expect(204);
    await Promise.all(
      Array.from({ length: 5 }, () =>
        http()
          .post(`/v1/cart/items/${shirt}`)
          .set('Host', TR)
          .set(bearer(alice))
          .send({ quantity: 1 })
          .expect(200),
      ),
    );
    expect((await cart(alice)).stores[0].items[0].quantity).toBe(6);
  });

  it('girişsiz önizleme: hesaplı sepetle aynı toplam; hiçbir şey yazmaz, yayında olmayanı göstermez', async () => {
    const { a, boot, shoe, alice } = await filledCart();
    const hidden = await listing(a, 'Gizli taslak', 10_000n, { status: 'DRAFT' });
    const gone = randomUUID();
    const before = await db().cartItem.count();
    const preview = (items: unknown) =>
      http().post('/v1/cart/preview').set('Host', TR).send({ items });
    const item = (listingId: string, quantity = 1) => ({ listingId, quantity });
    const res = await preview([item(boot), item(shoe), item(hidden), item(gone)]).expect(200);
    const mine = await cart(alice);
    expect(res.body.totals).toEqual(mine.totals);
    expect(res.body.stores).toEqual(mine.stores);
    expect(res.body).toMatchObject({
      count: 2,
      dropped: [hidden, gone],
      pending: [],
      unavailable: [],
    });
    expect(JSON.stringify(res.body)).not.toContain('Gizli taslak');
    expect(res.headers['cache-control'] ?? '').not.toContain('public');
    expect(await db().cartItem.count()).toBe(before);

    expect((await preview([]).expect(200)).body).toMatchObject({ count: 0, stores: [] });
    await preview([item('bozuk')]).expect(400);
    await preview([item(boot, 0)]).expect(400);
    await preview(Array.from({ length: 21 }, () => item(randomUUID()))).expect(400);
  });

  it('girişte birleştirme: büyük adet kalır, uygun olmayan atlanır, tekrarı zararsızdır', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    const shirt = await listing(a, 'Pamuklu tişört', 30_000n, { stock: 9 });
    const socks = await listing(a, 'Çorap', 5_000n, { stock: 2 });
    const boot = await listing(a, 'Siyah deri bot', 250_000n);
    const sold = await listing(a, 'Satılan ürün', 50_000n, { status: 'SOLD' });
    const alice = await buyer();
    const own = await listing(uuid(alice.user.id), 'Kendi ürünüm', 50_000n);
    await put(alice, shirt, 4).expect(204);
    const merge = (items: { listingId: string; quantity: number }[]) =>
      http().post('/v1/cart/merge').set('Host', TR).set(bearer(alice)).send({ items });
    const guest = [
      { listingId: shirt, quantity: 2 },
      { listingId: socks, quantity: 5 },
      { listingId: boot, quantity: 1 },
      { listingId: sold, quantity: 1 },
      { listingId: own, quantity: 1 },
    ];
    for (let i = 0; i < 2; i += 1) {
      expect((await merge(guest).expect(200)).body).toEqual({
        count: 3,
        merged: [shirt, socks, boot],
        skipped: 2,
        full: [],
      });
    }
    const rows = await db().cartItem.findMany({ where: { userId: uuid(alice.user.id) } });
    expect(new Map(rows.map((r) => [r.listingId, r.quantity]))).toEqual(
      new Map([
        [shirt, 4],
        [socks, 2],
        [boot, 1],
      ]),
    );
    await http().post('/v1/cart/merge').set('Host', TR).send({ items: guest }).expect(401);
  });

  it('birleştirmede sepet dolarsa hâlâ satılan ürün ayrı söylenir, kaybolmaz', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    const alice = await buyer();
    for (let i = 0; i < 19; i += 1) {
      const id = await listing(a, `Ürün ${i}`, 50_000n);
      await db().cartItem.create({
        data: { userId: uuid(alice.user.id), listingId: id, addedPriceMinor: 50_000n },
      });
    }
    const [boot, shoe] = [
      await listing(a, 'Siyah deri bot', 250_000n),
      await listing(a, 'Beyaz ayakkabı', 90_000n),
    ];
    const sold = await listing(a, 'Satılan ürün', 50_000n, { status: 'SOLD' });
    const res = await http()
      .post('/v1/cart/merge')
      .set('Host', TR)
      .set(bearer(alice))
      .send({ items: [boot, shoe, sold].map((listingId) => ({ listingId, quantity: 1 })) })
      .expect(200);
    expect(res.body).toEqual({ count: 20, merged: [boot], skipped: 1, full: [shoe] });
  });

  it('fiyatı değişen ve satılan ürün: satır nedeni ve eski fiyatla görünür', async () => {
    const { boot, shoe, alice } = await filledCart();
    await db().listing.update({ where: { id: boot }, data: { priceMinor: 200_000n } });
    await db().listing.update({ where: { id: shoe }, data: { status: 'SOLD' } });
    const body = await cart(alice);
    expect(body.stores).toHaveLength(1);
    expect(body.stores[0].items[0]).toMatchObject({
      price: { amountMinor: 200_000 },
      addedPrice: { amountMinor: 250_000 },
    });
    expect(body.unavailable).toEqual([
      expect.objectContaining({
        listingId: shoe,
        amounts: null,
        reason: 'payment.errors.listingUnavailable',
      }),
    ]);
    expect(body.totals.items.amountMinor).toBe(200_000);
  });
});

describe('sepetten tek ödeme', () => {
  it('iki mağaza, tek ödeme, iki sipariş, iki emanet kaydı; sepet boşalır', async () => {
    const { a, b, boot, shoe, alice } = await filledCart();
    const { totals } = await cart(alice);
    const body = { address: await address(), expectedTotalMinor: totals.total.amountMinor };
    await checkout(alice, '', body).expect(400);
    const placed = await checkout(alice, 'cart-key-0001', body).expect(201);
    expect(placed.body.group).toMatchObject({ status: 'PENDING', total: totals.total });
    expect(placed.body.group.orders).toHaveLength(2);
    // Aynı anahtar aynı grubu döner.
    const replay = await checkout(alice, 'cart-key-0001', body).expect(201);
    expect(replay.body.group.id).toBe(placed.body.group.id);
    expect(await db().checkoutGroup.count()).toBe(1);
    expect([await statusOf(boot), await statusOf(shoe)]).toEqual(['RESERVED', 'RESERVED']);

    // Ödeme beklerken ürünler sepette "ödeme bekliyor" altında; yeniden ödenemez.
    const waiting = await cart(alice);
    expect(waiting.stores).toEqual([]);
    expect(waiting.pending).toEqual([
      expect.objectContaining({ id: placed.body.group.id, count: 2, total: totals.total }),
    ]);
    const again = await checkout(alice, 'cart-key-0002', body).expect(409);
    expect(again.body.code).toBe('payment.errors.cartEmpty');

    const redirectUrl = placed.body.checkout.redirectUrl as string;
    const page = await http()
      .get(`/v1/dev/payments/${redirectUrl.split('/').at(-1)!}`)
      .expect(200);
    expect(page.body).toMatchObject({ purpose: 'cart', groupId: placed.body.group.id });
    await complete(redirectUrl);

    const orders = await db().order.findMany({ orderBy: { id: 'asc' } });
    expect(orders.map((o) => o.status)).toEqual(['PAID', 'PAID']);
    expect(new Set(orders.map((o) => o.sellerId))).toEqual(new Set([a, b]));
    const held = await db().journalEntry.findMany({ where: { kind: 'order.paid' } });
    expect(new Set(held.map((e) => e.orderId))).toEqual(new Set(orders.map((o) => o.id)));
    expect(await ledger.balance(db(), account.escrow)).toBe(BigInt(totals.total.amountMinor));
    expect(await ledger.trialBalance(db())).toBe(0n);
    expect(await cart(alice)).toMatchObject({ count: 0, stores: [], pending: [] });

    const group = await http()
      .get(`/v1/checkouts/${placed.body.group.id as string}`)
      .set('Host', TR)
      .set(bearer(alice))
      .expect(200);
    expect(group.body).toMatchObject({ status: 'PAID', total: totals.total });
    const stranger = await signedUp(h, TR, 'yabanci@example.com');
    await http()
      .get(`/v1/checkouts/${placed.body.group.id as string}`)
      .set('Host', TR)
      .set(bearer(stranger))
      .expect(404);
  });

  it('sepet değiştiyse 409: hiçbir ilan ayrılmaz, sipariş açılmaz', async () => {
    const { boot, shoe, alice } = await filledCart();
    const { totals } = await cart(alice);
    await db().listing.update({ where: { id: shoe }, data: { status: 'SOLD' } });
    const body = { address: await address(), expectedTotalMinor: totals.total.amountMinor };
    const res = await checkout(alice, 'cart-key-0003', body).expect(409);
    expect(res.body.code).toBe('payment.errors.cartChanged');
    expect(await statusOf(boot)).toBe('ACTIVE');
    expect(await db().order.count()).toBe(0);
    expect(await db().checkoutGroup.count()).toBe(0);
    // Kargolu üründe adres zorunlu.
    const { totals: now } = await cart(alice);
    await checkout(alice, 'cart-key-0004', { expectedTotalMinor: now.total.amountMinor }).expect(
      400,
    );
  });

  it('aynı ürüne iki sepet: biri alır, diğerinin hiçbir ürünü ayrılmaz', async () => {
    const { a, boot, shoe, alice } = await filledCart();
    const bob = await withPhone(h, TR, 'bora@example.com', '+905321112244');
    const scarf = await listing(a, 'Atkı', 70_000n);
    await put(bob, scarf).expect(204);
    await put(bob, boot).expect(204);
    const [first, second] = await Promise.all(
      [alice, bob].map(async (session, i) =>
        checkout(session, `race-key-000${i}`, {
          address: await address(),
          expectedTotalMinor: (await cart(session)).totals.total.amountMinor,
        }),
      ),
    );
    expect([first!.status, second!.status].sort()).toEqual([201, 409]);
    const aliceWon = first!.status === 201;
    expect(await statusOf(boot)).toBe('RESERVED');
    expect(await statusOf(shoe)).toBe(aliceWon ? 'RESERVED' : 'ACTIVE');
    expect(await statusOf(scarf)).toBe(aliceWon ? 'ACTIVE' : 'RESERVED');
    expect(await db().order.count()).toBe(2);
  });

  it('kart reddi ve süre dolumu: yeniden ödenir; dolunca ürünler sepete döner', async () => {
    const { boot, alice } = await filledCart();
    const { totals } = await cart(alice);
    const placed = await checkout(alice, 'cart-key-0005', {
      address: await address(),
      expectedTotalMinor: totals.total.amountMinor,
    }).expect(201);
    await complete(placed.body.checkout.redirectUrl as string, 'failure');
    const id = placed.body.group.id as string;
    const pay = () => http().post(`/v1/checkouts/${id}/pay`).set('Host', TR).set(bearer(alice));
    // Alıcı reddi görür; yeni deneme açılınca uyarı kalkar.
    const declined = async () =>
      (await http().get(`/v1/checkouts/${id}`).set('Host', TR).set(bearer(alice)).expect(200)).body
        .declined as boolean;
    expect(await declined()).toBe(true);
    expect((await pay().expect(200)).body.redirectUrl).toContain('/dev-payment/dev_tr_');
    expect(await declined()).toBe(false);
    // Gruptaki tek siparişin "öde" düğmesi de grubun oturumunu açar.
    const orderId = placed.body.group.orders[0].id as string;
    await http().post(`/v1/orders/${orderId}/pay`).set('Host', TR).set(bearer(alice)).expect(200);
    expect(await db().groupPayment.count()).toBe(3);

    await h.app.get(OrderTimersService).sweep('TR', new Date(Date.now() + 31 * 60_000));
    expect(await statusOf(boot)).toBe('ACTIVE');
    const body = await cart(alice);
    expect(body.pending).toEqual([]);
    expect(body.stores).toHaveLength(2);
    const group = await http()
      .get(`/v1/checkouts/${id}`)
      .set('Host', TR)
      .set(bearer(alice))
      .expect(200);
    expect(group.body.status).toBe('EXPIRED');
    expect((await pay().expect(409)).body.code).toBe('payment.errors.notPayable');
  });

  it('süre dolduktan sonra gelen ödeme: sayfa iadeyi söyler; başka marketin grubu 404', async () => {
    const { alice } = await filledCart();
    const { totals } = await cart(alice);
    const placed = await checkout(alice, 'cart-key-0011', {
      address: await address(),
      expectedTotalMinor: totals.total.amountMinor,
    }).expect(201);
    await h.app.get(OrderTimersService).sweep('TR', new Date(Date.now() + 31 * 60_000));
    await complete(placed.body.checkout.redirectUrl as string);
    const id = placed.body.group.id as string;
    const get = (publicId: string) =>
      http().get(`/v1/checkouts/${publicId}`).set('Host', TR).set(bearer(alice));
    expect((await get(id).expect(200)).body).toMatchObject({
      status: 'REFUNDED',
      total: totals.total,
      refund: totals.total,
    });
    await get(id.replace('tr_', 'bg_')).expect(404);
  });

  it('vazgeçme: ürünler hemen sepete döner; eski ödeme sayfası ödenirse para iade edilir', async () => {
    const { boot, shoe, alice } = await filledCart();
    const { totals } = await cart(alice);
    const place = async (key: string) =>
      (
        await checkout(alice, key, {
          address: await address(),
          expectedTotalMinor: totals.total.amountMinor,
        }).expect(201)
      ).body as { group: { id: string }; checkout: { redirectUrl: string } };
    const cancel = (id: string, session = alice) =>
      http().post(`/v1/checkouts/${id}/cancel`).set('Host', TR).set(bearer(session));
    const first = await place('cart-key-0021');
    const stranger = await signedUp(h, TR, 'yabanci@example.com');
    await cancel(first.group.id, stranger).expect(404);
    for (let i = 0; i < 2; i += 1) {
      const res = await cancel(first.group.id).expect(200);
      expect(res.body).toMatchObject({ status: 'CANCELLED', refund: null });
    }
    expect([await statusOf(boot), await statusOf(shoe)]).toEqual(['ACTIVE', 'ACTIVE']);
    const back = await cart(alice);
    expect(back.pending).toEqual([]);
    expect(back.totals.total).toEqual(totals.total);

    await complete(first.checkout.redirectUrl);
    expect((await cancel(first.group.id).expect(200)).body).toMatchObject({
      status: 'REFUNDED',
      refund: totals.total,
    });
    expect(await ledger.balance(db(), account.escrow)).toBe(0n);

    // Para alındı ama siparişe henüz işlenmedi: vazgeçilemez, önce ödeme sonuçlanır.
    const second = await place('cart-key-0022');
    await db().groupPayment.updateMany({
      where: { groupId: uuid(second.group.id) },
      data: { status: 'SUCCEEDED' },
    });
    expect((await cancel(second.group.id).expect(409)).body.code).toBe(
      'payment.errors.paymentProcessing',
    );
    expect(await statusOf(boot)).toBe('RESERVED');
  });

  it('satıcının kuruluş kaydı kapanırsa yalnızca onun ürünü ayrılır, kalan ödenir', async () => {
    const { b, boot, shoe, alice } = await filledCart();
    const { totals } = await cart(alice);
    const placed = (
      await checkout(alice, 'cart-key-0031', {
        address: await address(),
        expectedTotalMinor: totals.total.amountMinor,
      }).expect(201)
    ).body as { group: { id: string }; checkout: { redirectUrl: string } };
    const id = placed.group.id;
    const pay = () => http().post(`/v1/checkouts/${id}/pay`).set('Host', TR).set(bearer(alice));
    const view = async () =>
      (await http().get(`/v1/checkouts/${id}`).set('Host', TR).set(bearer(alice)).expect(200)).body;
    await db().subMerchant.update({ where: { userId: b }, data: { status: 'REJECTED' } });

    // İlk "öde": tutar değişti, önce alıcı görür.
    expect((await pay().expect(409)).body.code).toBe('payment.errors.cartSellerRemoved');
    const pending = await view();
    expect(pending).toMatchObject({ status: 'PENDING', removed: 1 });
    expect(pending.total.amountMinor).toBeLessThan(totals.total.amountMinor);
    expect([await statusOf(boot), await statusOf(shoe)]).toEqual(['RESERVED', 'ACTIVE']);
    expect((await cart(alice)).unavailable).toEqual([
      expect.objectContaining({ listingId: shoe, reason: 'payment.errors.sellerNotReady' }),
    ]);

    const { redirectUrl } = (await pay().expect(200)).body;
    await complete(redirectUrl);
    expect(await view()).toMatchObject({
      status: 'PAID',
      removed: 1,
      refund: null,
      total: pending.total,
    });
  });

  it('ayrılan ürünün parası eski sayfadan ödenirse iade edilir; hepsi kapanırsa grup biter', async () => {
    const { a, b, alice } = await filledCart();
    const { totals } = await cart(alice);
    const place = async (key: string) =>
      (
        await checkout(alice, key, {
          address: await address(),
          expectedTotalMinor: totals.total.amountMinor,
        }).expect(201)
      ).body as { group: { id: string }; checkout: { redirectUrl: string } };
    const pay = (id: string) =>
      http().post(`/v1/checkouts/${id}/pay`).set('Host', TR).set(bearer(alice));
    const view = async (id: string) =>
      (await http().get(`/v1/checkouts/${id}`).set('Host', TR).set(bearer(alice)).expect(200)).body;
    const all = await place('cart-key-0041');
    await db().subMerchant.updateMany({ data: { status: 'REJECTED' } });
    expect((await pay(all.group.id).expect(409)).body.code).toBe(
      'payment.errors.cartSellerRemoved',
    );
    expect(await view(all.group.id)).toMatchObject({ status: 'CANCELLED', refund: null });
    await pay(all.group.id).expect(409);

    await db().subMerchant.updateMany({ data: { status: 'ACTIVE' } });
    const stale = await place('cart-key-0042');
    await db().subMerchant.update({ where: { userId: b }, data: { status: 'REJECTED' } });
    await pay(stale.group.id).expect(409);
    await complete(stale.checkout.redirectUrl);
    const body = await view(stale.group.id);
    expect(body.status).toBe('PARTIAL');
    expect(body.refund.amountMinor + body.total.amountMinor).toBe(totals.total.amountMinor);
    const orders = await db().order.findMany({ where: { sellerId: a, status: 'PAID' } });
    expect(orders).toHaveLength(1);
  });

  it('tek sipariş: vazgeçilir, stok döner, tekrarı zararsızdır; satıcı ve grup siparişi bırakamaz', async () => {
    const { a, boot, alice } = await filledCart();
    const stocked = await listing(a, 'Pamuklu tişört', 30_000n, { stock: 5 });
    const order = async (key: string, listingId: string, quantity = 1) =>
      (
        await http()
          .post('/v1/orders')
          .set('Host', TR)
          .set(bearer(alice))
          .set('Idempotency-Key', key)
          .send({ listingId, fulfillment: 'SHIPPING', quantity, address: await address() })
          .expect(201)
      ).body.order as { id: string; actions: string[] };
    const abandon = (id: string, session = alice) =>
      http().post(`/v1/orders/${id}/abandon`).set('Host', TR).set(bearer(session));

    const single = await order('order-key-0001', stocked, 2);
    expect(single.actions).toEqual(['pay', 'abandon']);
    const stockOf = async () =>
      (await db().listing.findUniqueOrThrow({ where: { id: stocked } })).stock;
    expect(await stockOf()).toBe(3);
    await abandon(single.id, await signedUp(h, TR, 'yabanci@example.com')).expect(404);
    for (let i = 0; i < 2; i += 1) {
      expect((await abandon(single.id).expect(200)).body).toMatchObject({
        status: 'CANCELLED',
        actions: [],
      });
    }
    expect(await stockOf()).toBe(5);

    const direct = await order('order-key-0002', boot);
    expect(await statusOf(boot)).toBe('RESERVED');
    await db().payment.updateMany({
      where: { orderId: uuid(direct.id) },
      data: { status: 'SUCCEEDED' },
    });
    for (const call of [
      abandon(direct.id),
      http().post(`/v1/orders/${direct.id}/pay`).set('Host', TR).set(bearer(alice)),
    ]) {
      expect((await call.expect(409)).body.code).toBe('payment.errors.paymentProcessing');
    }

    const { totals } = await cart(alice);
    await checkout(alice, 'cart-key-0051', {
      address: await address(),
      expectedTotalMinor: totals.total.amountMinor,
    }).expect(201);
    const grouped = await db().order.findFirstOrThrow({
      where: { checkoutGroupId: { not: null } },
    });
    expect((await abandon(`tr_${grouped.id}`).expect(409)).body.code).toBe(
      'payment.errors.cartOrder',
    );
  });

  it('dolandırıcılık skoru sepetin bütününü görür: ürün sayısı ve toplam tutar', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    const alice = await buyer();
    for (let i = 0; i < 5; i += 1) {
      await put(alice, await listing(a, `Ceket ${i}`, 90_000n)).expect(204);
    }
    await checkout(alice, 'cart-key-0012', {
      address: await address(),
      expectedTotalMinor: (await cart(alice)).totals.total.amountMinor,
    }).expect(201);
    const orders = await db().order.findMany({ select: { id: true } });
    const rows = await db().riskAssessment.findMany({
      where: { orderId: { in: orders.map((o) => o.id) } },
    });
    expect(rows).toHaveLength(5);
    for (const row of rows) {
      expect((row.signals as { code: string }[]).map((s) => s.code)).toContain('ORDER_VELOCITY');
    }
  });

  it('anında teslimli kod: adetli, adressiz; kargolu ürünle aynı ödemede', async () => {
    const a = await store('kod-dunyasi', 'Kod Dünyası');
    const id = await epin(a);
    const alice = await buyer();
    expect((await put(alice, id).expect(409)).body.code).toBe('digital.errors.outOfStock');
    const session = await http()
      .post('/v1/auth/login')
      .set('Host', TR)
      .send({ email: 'kod-dunyasi@example.com', password: 'Guvenli-Parola-2026' })
      .expect(200);
    await db().user.update({ where: { id: a }, data: { kycLevel: 1 } });
    await http()
      .post(`/v1/me/listings/${id}/codes`)
      .set(bearer(session.body as Session))
      .send({ text: 'VLRT-AAAA-1111\nVLRT-BBBB-2222\nVLRT-CCCC-3333' })
      .expect(200);
    await put(alice, id, 2).expect(204);
    const body = await cart(alice);
    expect(body).toMatchObject({ needsAddress: false });
    expect(body.stores[0].items[0]).toMatchObject({ quantity: 2, maxQuantity: 3 });
    expect(body.totals.items.amountMinor).toBe(50_000);
    const placed = await checkout(alice, 'cart-key-0006', {
      expectedTotalMinor: body.totals.total.amountMinor,
    }).expect(201);
    await complete(placed.body.checkout.redirectUrl as string);
    expect(await db().order.findFirstOrThrow()).toMatchObject({ status: 'DELIVERED', quantity: 2 });
    expect(await db().digitalCode.count({ where: { status: 'SOLD' } })).toBe(2);
  });

  it('ilan sayfası sepete girebilen ilanı söyler', async () => {
    const a = await store('ayse-butik', 'Ayşe Butik');
    const boot = await listing(a, 'Siyah deri bot', 250_000n);
    const plain = await signedUp(h, TR, 'bireysel@example.com');
    const single = await listing(uuid(plain.user.id), 'Kullanılmış mont', 90_000n);
    const cartable = async (id: string) =>
      (await http().get(`/v1/listings/${id}`).set('Host', TR).expect(200)).body.cartable;
    expect(await cartable(boot)).toBe(true);
    expect(await cartable(single)).toBe(false);
  });
});
