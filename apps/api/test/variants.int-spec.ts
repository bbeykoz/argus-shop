import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { OrderTimersService } from '../src/orders/order-timers.service.js';
import { signedUp, withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Beden ve renk seçenekleri (ADR-0138): her seçeneğin stoğu ayrıdır, ilanın stoğu toplamlarıdır.
 * Sipariş ikisini birlikte düşürür ve geri verir; sepette iki beden iki satırdır.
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
const order = async (session: Session, listingId: string, variantId?: string, quantity = 1) =>
  http()
    .post('/v1/orders')
    .set('Host', TR)
    .set(bearer(session))
    .set('Idempotency-Key', randomUUID())
    .send({
      listingId,
      ...(variantId ? { variantId } : {}),
      fulfillment: 'SHIPPING',
      quantity,
      address: await address(),
    });
const row = (id: string) =>
  db().listing.findUniqueOrThrow({ where: { id }, select: { status: true, stock: true } });
const variants = async (session: Session, listingId: string) =>
  (
    await http()
      .get(`/v1/me/listings/${listingId}/variants`)
      .set('Host', TR)
      .set(bearer(session))
      .expect(200)
  ).body as {
    axes: { key: string; options: { value: string }[] }[];
    items: { id: string; size: string; color: string; stock: number }[];
  };
type Item = { size?: string; color?: string; stock: number; extraMinor?: number };
const save = (
  session: Session,
  listingId: string,
  items: Item[],
  expected: Record<string, number> = {},
  photos?: Record<string, string>,
) =>
  http()
    .put(`/v1/me/listings/${listingId}/variants`)
    .set('Host', TR)
    .set(bearer(session))
    .send({ items, expected, ...(photos ? { photos } : {}) });
const seen = (items: readonly { id: string; stock: number }[]) =>
  Object.fromEntries(items.map((item) => [item.id, item.stock]));

/** 38 (2 adet) ve 39 (1 adet) numarası olan ürün. */
async function sized(
  shop: Session,
  items: Item[] = [
    { size: '38', stock: 2 },
    { size: '39', stock: 1 },
  ],
) {
  const shoe = await listing(shop, 5, { attributes: { size: '40' } });
  await save(shop, shoe, items).expect(200);
  const rows = (await variants(shop, shoe)).items;
  return { shoe, id: (size: string) => rows.find((item) => item.size === size)!.id };
}
const stocks = async (listingId: string) => {
  const rows = await db().listingVariant.findMany({
    where: { listingId },
    orderBy: { sortOrder: 'asc' },
  });
  return { total: (await row(listingId)).stock, each: rows.map((r) => r.stock) };
};
const complete = (redirectUrl: string) =>
  http()
    .post(`/v1/dev/payments/${redirectUrl.split('/').at(-1)!}/complete`)
    .send({ outcome: 'success' })
    .expect(200);

describe('beden ve renk seçenekleri', () => {
  it('mağaza yazar, alıcı ilan sayfasında görür; toplam stok birlikte değişir', async () => {
    const shop = await seller('butik');
    const shoe = await listing(shop, 5, { attributes: { size: '40' } });
    const empty = await variants(shop, shoe);
    expect(empty.items).toEqual([]);
    expect(empty.axes.map((axis) => axis.key)).toEqual(['size', 'color']);

    const items = [
      { size: '38', color: 'black', stock: 2 },
      { size: '39', color: 'black', stock: 0 },
      { size: '39', color: 'white', stock: 20 },
    ];
    await save(shop, shoe, items).expect(200, { stock: 22, count: 3 });
    expect(await stocks(shoe)).toEqual({ total: 22, each: [2, 0, 20] });

    const page = (await http().get(`/v1/listings/${shoe}`).set('Host', TR).expect(200)).body;
    expect(page.variants.axes.map((a: { options: { value: string }[] }) => a.options)).toEqual([
      [
        { value: '38', label: '38' },
        { value: '39', label: '39' },
      ],
      [
        { value: 'black', label: 'Siyah' },
        { value: 'white', label: 'Beyaz' },
      ],
    ]);
    // Bol stoğun sayısı herkese gösterilmez.
    expect(
      page.variants.items.map((v: { max: number; left: number | null }) => [v.max, v.left]),
    ).toEqual([
      [2, 2],
      [0, 0],
      [10, null],
    ]);
    // Beden ve renk seçicide durur, özellik satırında yinelenmez.
    expect(page.attributes.map((a: { key: string }) => a.key)).not.toContain('size');

    // Eski sayılarla kayıt reddedilir; güncel sayılarla kaldırılan seçenek silinir.
    const stale = await save(shop, shoe, [{ size: '38', color: 'black', stock: 9 }]);
    expect(stale.status).toBe(409);
    expect(stale.text).toContain('stockChanged');
    const now = seen((await variants(shop, shoe)).items);
    await save(shop, shoe, [{ size: '38', color: 'black', stock: 9 }], now).expect(200);
    expect(await stocks(shoe)).toEqual({ total: 9, each: [9] });
    // Seçenekler kalkınca toplam stok kalır.
    await save(shop, shoe, [], seen((await variants(shop, shoe)).items)).expect(200);
    expect(await stocks(shoe)).toEqual({ total: 9, each: [] });
    const plain = (await http().get(`/v1/listings/${shoe}`).set('Host', TR).expect(200)).body;
    expect(plain.variants).toBeNull();
  });

  it('yalnızca mağaza sahibi ve kategorideki değerlerle; düz stok formu kapalıdır', async () => {
    const shop = await seller('butik');
    const other = await seller('baska');
    const person = await seller('bireysel', false);
    const { shoe } = await sized(shop);
    await save(other, shoe, []).expect(404);
    const own = await listing(person, null);
    expect((await save(person, own, [{ size: '38', stock: 1 }])).text).toContain('stockStoreOnly');
    const fresh = await listing(shop, 1);
    for (const items of [
      [{ size: '99', stock: 1 }],
      [{ stock: 1 }],
      [
        { size: '38', stock: 1 },
        { size: '38', stock: 2 },
      ],
      [
        { size: '38', stock: 1 },
        { size: '39', color: 'black', stock: 2 },
      ],
      [{ size: '38', stock: 1_000_001 }],
      // İlanın fiyatından satılan bir seçenek kalmalı (ADR-0152).
      [{ size: '38', stock: 1, extraMinor: 100 }],
    ]) {
      await save(shop, fresh, items).expect(400);
    }
    const flat = await http()
      .put(`/v1/me/listings/${shoe}/stock`)
      .set('Host', TR)
      .set(bearer(shop))
      .send({ stock: 50 });
    expect(flat.status).toBe(409);
    expect(flat.text).toContain('stockHasVariants');
  });

  it('sipariş seçilen bedenden düşer, başlığında yazar; iptalde bir kez geri gelir', async () => {
    const shop = await seller('butik');
    const { shoe, id } = await sized(shop);
    const alice = await buyer(1);
    expect((await order(alice, shoe)).text).toContain('variantRequired');
    const foreign = await sized(shop);
    expect((await order(alice, shoe, foreign.id('38'))).text).toContain('variantUnavailable');

    const placed = await order(alice, shoe, id('38'), 2);
    expect(placed.status, placed.text).toBe(201);
    expect(placed.body.order.listing.title).toContain('(38)');
    expect(await stocks(shoe)).toEqual({ total: 1, each: [0, 1] });
    // Toplam stok varken de biten beden satılmaz.
    expect((await order(await buyer(2), shoe, id('38'))).text).toContain('outOfStock');

    await complete(placed.body.checkout.redirectUrl);
    await http()
      .post(`/v1/orders/${placed.body.order.id}/cancel`)
      .set('Host', TR)
      .set(bearer(shop))
      .expect(200);
    expect(await stocks(shoe)).toEqual({ total: 3, each: [2, 1] });
  });

  it('bedenin farkı siparişe, sepete ve teklife eklenir; rengin fotoğrafı seçicide ve sepettedir', async () => {
    const shop = await seller('butik');
    const shoe = await listing(shop, 5, { attributes: { size: '40' } });
    const [front, back] = await Promise.all(
      [0, 1].map((sortOrder) =>
        db().listingPhoto.create({
          data: {
            listingId: shoe,
            status: 'READY',
            sortOrder,
            publicKey: `public/listings/tr/${shoe}/${sortOrder}`,
            width: 800,
            height: 600,
          },
        }),
      ),
    );
    const items = [
      { size: '38', color: 'black', stock: 2 },
      { size: '39', color: 'white', stock: 2, extraMinor: 25_000 },
    ];
    // Satılmayan renge fotoğraf bağlanmaz.
    await save(shop, shoe, items, {}, { [back!.id]: 'red' }).expect(400);
    await save(shop, shoe, items, {}, { [back!.id]: 'white' }).expect(200);

    const page = (await http().get(`/v1/listings/${shoe}`).set('Host', TR).expect(200)).body;
    expect(page.price.amountMinor).toBe(100_000);
    expect(
      page.variants.items.map((v: { price: { amountMinor: number } }) => v.price.amountMinor),
    ).toEqual([100_000, 125_000]);
    expect(page.variants.photos).toEqual({
      white: { id: back!.id, thumb: expect.stringContaining('1-320.webp') },
    });

    const white = (await variants(shop, shoe)).items.find((item) => item.size === '39')!;
    const alice = await buyer(1);
    const placed = await order(alice, shoe, white.id, 2);
    expect(placed.status, placed.text).toBe(201);
    const created = await db().order.findFirstOrThrow({ where: { listingId: shoe } });
    expect(created.itemMinor).toBe(250_000n);

    const bob = await buyer(2);
    await save(shop, shoe, items, seen((await variants(shop, shoe)).items)).expect(200);
    await http()
      .post(`/v1/cart/items/${shoe}_${white.id}`)
      .set('Host', TR)
      .set(bearer(bob))
      .send({ quantity: 1 })
      .expect(200);
    const cart = (await http().get('/v1/cart').set('Host', TR).set(bearer(bob)).expect(200)).body;
    // Renkler gönderilmeyen kayıtta fotoğrafın rengi durur.
    expect(cart.stores[0].items[0]).toMatchObject({
      price: { amountMinor: 125_000 },
      addedPrice: { amountMinor: 125_000 },
      cover: expect.stringContaining('1-320.webp'),
    });
    // Renk kaldırılınca fotoğraf ortak olur.
    const now = seen((await variants(shop, shoe)).items);
    await save(shop, shoe, [items[0]!], now).expect(200);
    expect(await db().listingPhoto.findUniqueOrThrow({ where: { id: back!.id } })).toMatchObject({
      color: null,
    });
    expect(front!.color).toBeNull();
  });

  it('ödenmeyen sipariş bedenini bir kez geri verir', async () => {
    const shop = await seller('butik');
    const { shoe, id } = await sized(shop);
    expect((await order(await buyer(1), shoe, id('39'))).status).toBe(201);
    expect(await stocks(shoe)).toEqual({ total: 2, each: [2, 0] });
    const later = new Date(Date.now() + 31 * 60_000);
    await h.app.get(OrderTimersService).sweep('TR', later);
    await h.app.get(OrderTimersService).sweep('TR', later);
    expect(await stocks(shoe)).toEqual({ total: 3, each: [2, 1] });
  });

  it('son bedene aynı anda gelen iki siparişten biri açılır', async () => {
    const shop = await seller('butik');
    const { shoe, id } = await sized(shop);
    const [a, b] = [await buyer(1), await buyer(2)];
    const results = await Promise.all([order(a, shoe, id('39')), order(b, shoe, id('39'))]);
    expect(results.map((r) => r.status).toSorted()).toEqual([201, 409]);
    expect(await stocks(shoe)).toEqual({ total: 2, each: [2, 0] });
  });

  it('satıcının kaldırdığı seçeneğin adedi iptalde geri eklenmez: toplam tutarlı kalır', async () => {
    const shop = await seller('butik');
    const { shoe, id } = await sized(shop);
    const placed = await order(await buyer(1), shoe, id('39'));
    const now = seen((await variants(shop, shoe)).items);
    await save(shop, shoe, [{ size: '38', stock: 2 }], now).expect(200);
    await complete(placed.body.checkout.redirectUrl);
    await http()
      .post(`/v1/orders/${placed.body.order.id}/cancel`)
      .set('Host', TR)
      .set(bearer(shop))
      .expect(200);
    expect(await stocks(shoe)).toEqual({ total: 2, each: [2] });
  });

  it('sepette iki beden iki satırdır; adet ve çıkarma kendi satırına gider', async () => {
    const shop = await seller('butik');
    const { shoe, id } = await sized(shop);
    const alice = await buyer(1);
    const item = (method: 'post' | 'put' | 'delete', ref: string, quantity?: number) =>
      http()
        [method](`/v1/cart/items/${ref}`)
        .set('Host', TR)
        .set(bearer(alice))
        .send(quantity === undefined ? undefined : { quantity });
    const ref = (size: string) => `${shoe}_${id(size)}`;
    expect((await item('post', shoe, 1)).text).toContain('variantRequired');
    await item('post', ref('38'), 1).expect(200);
    await item('post', ref('39'), 1).expect(200);
    await item('put', ref('38'), 2).expect(204);

    const cart = async () =>
      (await http().get('/v1/cart').set('Host', TR).set(bearer(alice)).expect(200)).body;
    const full = await cart();
    expect(full.count).toBe(2);
    expect(
      full.stores[0].items.map((l: { ref: string; variant: string; quantity: number }) => [
        l.ref,
        l.variant,
        l.quantity,
      ]),
    ).toEqual([
      [ref('38'), '38', 2],
      [ref('39'), '39', 1],
    ]);

    // Girişsiz önizleme aynı satırları verir; kaldırılan seçenek düşer.
    const preview = await http()
      .post('/v1/cart/preview')
      .set('Host', TR)
      .send({
        items: [
          { listingId: shoe, variantId: id('38'), quantity: 2 },
          { listingId: shoe, variantId: randomUUID(), quantity: 1 },
        ],
      })
      .expect(200);
    expect(preview.body.stores[0].items[0]).toMatchObject({ ref: ref('38'), variant: '38' });
    expect(preview.body.dropped).toHaveLength(1);

    const placed = await http()
      .post('/v1/cart/checkout')
      .set('Host', TR)
      .set(bearer(alice))
      .set('Idempotency-Key', 'variant-cart-0001')
      .send({
        expectedTotalMinor: full.totals.total.amountMinor,
        address: await address(),
      })
      .expect(201);
    expect(await stocks(shoe)).toEqual({ total: 0, each: [0, 0] });
    await complete(placed.body.checkout.redirectUrl);
    expect((await cart()).count).toBe(0);

    await item('delete', ref('38')).expect(204);
  });
});
