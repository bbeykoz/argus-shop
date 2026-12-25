import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { OrderTimersService } from '../src/orders/order-timers.service.js';
import { OrderTransitions } from '../src/orders/order-transitions.service.js';
import { signedUp, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Giydirme d3 (ADR-0101): mağaza aynı üründen birden çok adet satar. Stok sipariş açılırken düşer,
 * ödenmeyen ve iade edilen siparişte bir kez geri gelir; stoksuz ilan tek üründür (ADR-0032).
 */
const TR = 'tr.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');
const DAY = 86_400_000;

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

async function seller(slug: string, withStore = true): Promise<Session> {
  const session = await signedUp(h, TR, `${slug}@example.com`);
  const id = uuid(session.user.id);
  await db().user.update({ where: { id }, data: { kycLevel: 2 } });
  if (withStore) {
    await db().store.create({ data: { userId: id, slug, name: slug } });
    await db().storeSubscription.create({
      data: {
        userId: id,
        plan: 'gallery',
        startsAt: new Date(Date.now() - DAY),
        endsAt: new Date(Date.now() + 30 * DAY),
        renewMonths: 1,
      },
    });
  }
  await db().subMerchant.create({
    data: { userId: id, provider: 'dev', providerRef: `dev-sm-${id}`, status: 'ACTIVE' },
  });
  return session;
}

async function listing(owner: Session, stock: number | null, extra: object = {}) {
  const row = await db().listing.create({
    data: {
      id: randomUUID(),
      sellerId: uuid(owner.user.id),
      categoryId: SHOES,
      status: 'ACTIVE',
      title: 'Beyaz spor ayakkabı',
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      priceMinor: 100_000n,
      currency: 'TRY',
      delivery: ['SHIPPING'],
      safePayment: true,
      stock,
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * DAY),
      ...extra,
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

const buyer = (n: number) => withPhone(h, TR, `alici${n}@example.com`, `+90532111223${n}`);
const order = async (session: Session, listingId: string, quantity = 1, key = randomUUID()) =>
  http()
    .post('/v1/orders')
    .set('Host', TR)
    .set(bearer(session))
    .set('Idempotency-Key', key)
    .send({ listingId, fulfillment: 'SHIPPING', quantity, address: await address() });
const row = (id: string) =>
  db().listing.findUniqueOrThrow({ where: { id }, select: { status: true, stock: true } });
const setStock = (session: Session, listingId: string, stock: number) =>
  http()
    .put(`/v1/me/listings/${listingId}/stock`)
    .set('Host', TR)
    .set(bearer(session))
    .send({ stock });
const complete = (redirectUrl: string) =>
  http()
    .post(`/v1/dev/payments/${redirectUrl.split('/').at(-1)!}/complete`)
    .send({ outcome: 'success' })
    .expect(200);

/** Siparişi zamanı ileri alıp kargo ve onaydan geçirir. */
async function finish(orderId: string) {
  const transitions = h.app.get(OrderTransitions);
  await transitions.apply('TR', orderId, 'shipped', { actor: 'SYSTEM', now: new Date() });
  await transitions.apply('TR', orderId, 'delivered', { actor: 'SYSTEM', now: new Date() });
  const { buyerId } = await db().order.findUniqueOrThrow({ where: { id: orderId } });
  await transitions.apply('TR', orderId, 'approved', { actor: 'BUYER', actorId: buyerId });
}

describe('mağaza stoğu', () => {
  it('ürün stok bitene kadar birden çok alıcıya satılır; ilan yayında kalır', async () => {
    const shop = await seller('butik');
    const shoe = await listing(shop, 3);
    const [a, b, c] = [await buyer(1), await buyer(2), await buyer(3)];

    const first = await order(a, shoe, 2);
    expect(first.status, first.text).toBe(201);
    expect(first.body.order).toMatchObject({ quantity: 2, status: 'PENDING_PAYMENT' });
    // İki ürün, tek paket: kargo bir kez.
    const single = await http()
      .post('/v1/orders/quote')
      .set('Host', TR)
      .set(bearer(b))
      .send({ listingId: shoe, fulfillment: 'SHIPPING' })
      .expect(200);
    expect(single.body).toMatchObject({ quantity: 1, stocked: true, maxQuantity: 1 });
    expect(first.body.order.amounts.item.amountMinor).toBe(200_000);
    expect(first.body.order.amounts.shipping).toEqual(single.body.amounts.shipping);

    expect((await order(b, shoe)).status).toBe(201);
    expect(await row(shoe)).toEqual({ status: 'ACTIVE', stock: 0 });

    const late = await order(c, shoe);
    expect(late.status).toBe(409);
    expect(late.text).toContain('outOfStock');
  });

  it('son adede aynı anda gelen iki siparişten biri açılır', async () => {
    const shop = await seller('butik');
    const shoe = await listing(shop, 1);
    const [a, b] = [await buyer(1), await buyer(2)];
    const results = await Promise.all([order(a, shoe), order(b, shoe)]);
    expect(results.map((r) => r.status).toSorted()).toEqual([201, 409]);
    expect(await row(shoe)).toEqual({ status: 'ACTIVE', stock: 0 });
  });

  it('ödenmeyen sipariş adedini bir kez geri verir; taramanın tekrarı artırmaz', async () => {
    const shop = await seller('butik');
    const shoe = await listing(shop, 5);
    expect((await order(await buyer(1), shoe, 2)).status).toBe(201);
    expect(await row(shoe)).toEqual({ status: 'ACTIVE', stock: 3 });
    const later = new Date(Date.now() + 31 * 60_000);
    await h.app.get(OrderTimersService).sweep('TR', later);
    await h.app.get(OrderTimersService).sweep('TR', later);
    expect(await row(shoe)).toEqual({ status: 'ACTIVE', stock: 5 });
  });

  it('satıcı iptali adedi geri verir; mağazası bitmiş olsa da', async () => {
    const shop = await seller('butik');
    const shoe = await listing(shop, 2);
    const placed = await order(await buyer(1), shoe, 2);
    await complete(placed.body.checkout.redirectUrl);
    await db().storeSubscription.updateMany({ data: { endsAt: new Date(Date.now() - 1000) } });
    await http()
      .post(`/v1/orders/${placed.body.order.id}/cancel`)
      .set('Host', TR)
      .set(bearer(shop))
      .expect(200);
    expect(await row(shoe)).toEqual({ status: 'ACTIVE', stock: 2 });
  });

  it('stok bitse de açık sipariş varken ilan kapanmaz; son sipariş tamamlanınca satıldı olur', async () => {
    const shop = await seller('butik');
    const shoe = await listing(shop, 2);
    const orders = [await order(await buyer(1), shoe), await order(await buyer(2), shoe)];
    for (const placed of orders) await complete(placed.body.checkout.redirectUrl);
    await finish(uuid(orders[0]!.body.order.id));
    expect(await row(shoe)).toEqual({ status: 'ACTIVE', stock: 0 });
    await finish(uuid(orders[1]!.body.order.id));
    expect(await row(shoe)).toEqual({ status: 'SOLD', stock: 0 });

    // Yeni stok ilanı yeniden yayına alır.
    await setStock(shop, shoe, 4).expect(200);
    expect(await row(shoe)).toEqual({ status: 'ACTIVE', stock: 4 });
  });

  it('satıcı ilanı kendisi kapattıysa geri dönen adet onu yeniden açmaz', async () => {
    const shop = await seller('butik');
    const shoe = await listing(shop, 1);
    const placed = await order(await buyer(1), shoe);
    await complete(placed.body.checkout.redirectUrl);
    await db().listing.update({ where: { id: shoe }, data: { status: 'SOLD' } });
    await http()
      .post(`/v1/orders/${placed.body.order.id}/cancel`)
      .set('Host', TR)
      .set(bearer(shop))
      .expect(200);
    expect(await row(shoe)).toEqual({ status: 'SOLD', stock: 1 });
  });

  it('stoksuz ilan tek üründür: rezerve olur, adet 1', async () => {
    const shop = await seller('butik');
    const shoe = await listing(shop, null);
    const a = await buyer(1);
    expect((await order(a, shoe, 2)).status).toBe(400);
    expect((await order(a, shoe)).status).toBe(201);
    expect(await row(shoe)).toEqual({ status: 'RESERVED', stock: null });
    // Ayrılmış tek ürüne stok girilemez: açık siparişin rezervasyonu bozulmaz.
    await setStock(shop, shoe, 10).expect(409);
  });

  it('stoğu yalnızca mağaza, kargolu fiziksel ürününe girer', async () => {
    const shop = await seller('butik');
    const person = await seller('bireysel', false);
    const own = await listing(shop, null);
    await setStock(shop, own, 20).expect(200, { stock: 20 });
    expect(await row(own)).toEqual({ status: 'ACTIVE', stock: 20 });
    const other = await listing(person, null);
    const refused = await setStock(person, other, 20);
    expect(refused.status).toBe(409);
    expect(refused.text).toContain('stockStoreOnly');
    await setStock(person, own, 1).expect(404);
    // Alıcı bol stoğun sayısını görmez, azalınca kalan adedi görür.
    const page = async () =>
      (await http().get(`/v1/listings/${own}`).set('Host', TR).expect(200)).body.stock;
    expect(await page()).toEqual({ max: 10, left: null });
    await setStock(shop, own, 3).expect(200);
    expect(await page()).toEqual({ max: 3, left: 3 });
    const mine = async (session: Session) =>
      (await http().get('/v1/me/listings').set('Host', TR).set(bearer(session)).expect(200)).body
        .items[0].storeStock;
    expect(await mine(shop)).toEqual({ count: 3 });
    expect(await mine(person)).toBeNull();
    const pickup = await listing(shop, null, { delivery: ['PICKUP'] });
    await setStock(shop, pickup, 5).expect(409);
    await setStock(shop, own, 1_000_001).expect(400);
  });

  it('sepette adet seçilir; stok azalınca satır kalan adedi söyler', async () => {
    const shop = await seller('butik');
    const shoe = await listing(shop, 5);
    const alice = await buyer(1);
    const put = (quantity: number) =>
      http()
        .put(`/v1/cart/items/${shoe}`)
        .set('Host', TR)
        .set(bearer(alice))
        .send({ quantity })
        .expect(204);
    const cart = async () =>
      (await http().get('/v1/cart').set('Host', TR).set(bearer(alice)).expect(200)).body;
    await put(5);
    const full = await cart();
    expect(full.stores[0].items[0]).toMatchObject({ quantity: 5, maxQuantity: 5 });
    expect(full.totals.items.amountMinor).toBe(500_000);
    await setStock(shop, shoe, 3).expect(200);
    const short = await cart();
    expect(short.unavailable[0]).toMatchObject({ quantity: 5, maxQuantity: 3 });
    expect(short.unavailable[0].reason).toContain('outOfStock');
  });

  it('mağazası biten satıcı stoğu azaltabilir ve görür, artıramaz', async () => {
    const shop = await seller('butik');
    const shoe = await listing(shop, 20);
    const single = await listing(shop, null);
    await db().storeSubscription.updateMany({ data: { endsAt: new Date(Date.now() - 1000) } });
    const mine = (await http().get('/v1/me/listings').set('Host', TR).set(bearer(shop))).body
      .items as { id: string; storeStock: unknown }[];
    expect(mine.find((l) => l.id === shoe)!.storeStock).toEqual({ count: 20 });
    expect(mine.find((l) => l.id === single)!.storeStock).toBeNull();
    expect((await setStock(shop, shoe, 21)).text).toContain('stockStoreOnly');
    expect((await setStock(shop, single, 1)).text).toContain('stockStoreOnly');
    await setStock(shop, shoe, 0).expect(200);
    expect((await order(await buyer(1), shoe)).text).toContain('outOfStock');
  });

  it('kargodan ya da Güvenli Öde kapsamından çıkan ürünün stoğu kalkar', async () => {
    const shop = await seller('butik');
    const pickup = await listing(shop, 5);
    const kept = await listing(shop, 5);
    const edit = (id: string, body: object) =>
      http().patch(`/v1/me/listings/${id}`).set('Host', TR).set(bearer(shop)).send(body);
    // Düzeltilmeyi bekleyen ilan: tam kayıt (fotoğraf, yer) aranmaz.
    await db().listing.updateMany({ data: { status: 'REJECTED' } });
    await edit(kept, { delivery: ['SHIPPING', 'PICKUP'] }).expect(200);
    expect((await row(kept)).stock).toBe(5);
    await edit(pickup, { delivery: ['PICKUP'] }).expect(200);
    expect((await row(pickup)).stock).toBeNull();
  });

  it('form açıkken satış olduysa stok üzerine yazılmaz', async () => {
    const shop = await seller('butik');
    const shoe = await listing(shop, 5);
    const save = (stock: number, expected: number | null) =>
      http()
        .put(`/v1/me/listings/${shoe}/stock`)
        .set('Host', TR)
        .set(bearer(shop))
        .send({ stock, expected });
    expect((await order(await buyer(1), shoe, 3)).status).toBe(201);
    const stale = await save(6, 5);
    expect(stale.status).toBe(409);
    expect(stale.text).toContain('stockChanged');
    expect((await row(shoe)).stock).toBe(2);
    await save(6, 2).expect(200, { stock: 6 });
  });

  it('dolandırıcılık incelemesinde reddedilen, kargolanmamış sipariş adedini geri verir', async () => {
    const shop = await seller('butik');
    const shoe = await listing(shop, 10);
    const placed = await order(await buyer(1), shoe, 5);
    await complete(placed.body.checkout.redirectUrl);
    await h.app.get(OrderTransitions).apply('TR', uuid(placed.body.order.id), 'riskRejected', {
      actor: 'STAFF',
      actorId: randomUUID(),
    });
    expect((await row(shoe)).stock).toBe(10);
  });

  it('son iki sipariş aynı anda tamamlanınca ilan satıldı olur', async () => {
    const shop = await seller('butik');
    const transitions = h.app.get(OrderTransitions);
    const [a, b] = [await buyer(1), await buyer(2)];
    for (let i = 0; i < 6; i += 1) {
      const shoe = await listing(shop, 2);
      const ids: string[] = [];
      for (const session of [a, b]) {
        const placed = await order(session, shoe);
        await complete(placed.body.checkout.redirectUrl);
        const id = uuid(placed.body.order.id);
        await transitions.apply('TR', id, 'shipped', { actor: 'SYSTEM', now: new Date() });
        await transitions.apply('TR', id, 'delivered', { actor: 'SYSTEM', now: new Date() });
        ids.push(id);
      }
      const approve = (n: number) =>
        transitions.apply('TR', ids[n]!, 'approved', {
          actor: 'BUYER',
          actorId: uuid([a, b][n]!.user.id),
        });
      // İlk turda defter hesapları açılır; sonraki turlar aynı anda tamamlanır.
      if (i === 0) {
        await approve(0);
        await approve(1);
      } else await Promise.all([approve(0), approve(1)]);
      expect(await row(shoe)).toEqual({ status: 'SOLD', stock: 0 });
    }
  });
});
