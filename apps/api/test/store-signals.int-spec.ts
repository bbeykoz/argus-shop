import { randomUUID } from 'node:crypto';
import type { Client } from '@elastic/elasticsearch';
import request from 'supertest';
import { CatalogService } from '../src/catalog/catalog.service.js';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { SearchIndexService } from '../src/search/search-index.service.js';
import { SearchIndexer } from '../src/search/search-indexer.service.js';
import { StoreShelvesService } from '../src/stores/store-shelves.service.js';
import { withPhone } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Giydirme d1 (ADR-0099): mağaza sinyalleri gerçek SQL ve Elasticsearch ile. Kartta tik, puan ve
 * hızlı teslimat; hızlı süzgeçler ve kesişimleri; mağaza içi arama; öne çıkan mağazalar.
 */
const TR = 'tr.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');
const EPIN = stableId('category:digital.epin');
const DIGITAL = stableId('category:digital');
const CARS = stableId('category:vehicles.cars');
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

let h: Harness;
let indexer: SearchIndexer;
let es: Client;
let alias: string;
const db = () => h.databases.db('TR');
const get = (path: string) => request(h.app.getHttpServer()).get(path).set('Host', TR).expect(200);

beforeAll(async () => {
  h = await createHarness({ LISTING_REVIEW_MODE: 'auto', OCR_ENABLED: 'false' });
  await h.app.get(CatalogSeeder).seed('TR');
  indexer = h.app.get(SearchIndexer);
  const index = h.app.get(SearchIndexService);
  es = index.client;
  alias = index.alias('TR');
});
afterAll(async () => {
  const indices = Object.keys(await es.indices.get({ index: `${alias}-*` }));
  if (indices.length > 0) await es.indices.delete({ index: indices });
  await h.close();
});
beforeEach(async () => {
  await h.reset();
  await indexer.reindex('TR');
});

interface Shop {
  readonly slug: string;
  readonly phone: string;
  readonly kycLevel: number;
  readonly ratings: readonly number[];
  readonly shipHours: number | null;
  readonly endsIn?: number;
}

async function shop(input: Shop) {
  const session = await withPhone(h, TR, `${input.slug}@example.com`, input.phone);
  const id = session.user.id.replace(/^[a-z]{2}_/, '');
  await db().user.update({ where: { id }, data: { kycLevel: input.kycLevel } });
  await db().store.create({ data: { userId: id, slug: input.slug, name: input.slug } });
  await db().storeSubscription.create({
    data: {
      userId: id,
      plan: 'gallery',
      startsAt: new Date(Date.now() - 2 * DAY),
      endsAt: new Date(Date.now() + (input.endsIn ?? 30 * DAY)),
      renewMonths: 1,
    },
  });
  const paidAt = new Date(Date.now() - 5 * DAY);
  const orders = Math.max(input.ratings.length, input.shipHours === null ? 0 : 5);
  for (let i = 0; i < orders; i++) {
    const order = await db().order.create({
      data: {
        listingId: randomUUID(),
        listingTitle: 'Test',
        sellerId: id,
        buyerId: randomUUID(),
        fulfillment: 'SHIPPING',
        status: 'COMPLETED',
        currency: 'TRY',
        itemMinor: 10_000n,
        shippingMinor: 0n,
        buyerTotalMinor: 10_000n,
        sellerCommissionMinor: 500n,
        sellerNetMinor: 9_500n,
        paymentDeadline: new Date(),
        paidAt,
        shippedAt:
          input.shipHours === null ? null : new Date(paidAt.getTime() + input.shipHours * HOUR),
      },
    });
    const rating = input.ratings[i];
    if (rating !== undefined) {
      await db().review.create({
        data: { orderId: order.id, sellerId: id, buyerId: order.buyerId, rating, locale: 'tr' },
      });
    }
  }
  return { id, publicId: session.user.id };
}

async function listing(
  sellerId: string,
  title: string,
  shippingPayer: 'BUYER' | 'SELLER',
  categoryId = SHOES,
) {
  await db().listing.create({
    data: {
      sellerId,
      categoryId,
      title,
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      currency: 'TRY',
      priceMinor: 150_000n,
      status: 'ACTIVE',
      delivery: ['SHIPPING'],
      shippingPayer,
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * DAY),
      attributes: {},
    },
  });
}

const titles = async (query: string) =>
  ((await get(`/v1/search?${query}`)).body.items as { title: string }[])
    .map((item) => item.title)
    .sort();

describe('mağaza sinyalleri', () => {
  it('kart, süzgeçler, mağaza içi arama ve öne çıkan mağazalar', async () => {
    const top = await shop({
      slug: 'yuksek-puan',
      phone: '+905301120001',
      kycLevel: 3,
      ratings: [5, 5, 4, 5],
      shipHours: 10,
    });
    const slow = await shop({
      slug: 'yavas-magaza',
      phone: '+905301120002',
      kycLevel: 1,
      ratings: [5, 5],
      shipHours: 60,
    });
    const plain = await withPhone(h, TR, 'bireysel@example.com', '+905301120003');
    await listing(top.id, 'Kırmızı koşu ayakkabısı', 'SELLER');
    await listing(top.id, 'Mavi bot', 'BUYER');
    await listing(slow.id, 'Yeşil terlik', 'SELLER');
    await listing(plain.user.id.replace(/^[a-z]{2}_/, ''), 'Bireysel ayakkabı', 'BUYER');
    await indexer.drain('TR', { refresh: true });

    const cards = (await get('/v1/search?store=true')).body.items as {
      title: string;
      store: unknown;
    }[];
    expect(cards).toHaveLength(3);
    expect(cards.find((c) => c.title === 'Mavi bot')!.store).toEqual({
      slug: 'yuksek-puan',
      name: 'yuksek-puan',
      rating: 4.8,
      reviewCount: 4,
      verified: true,
      fast: true,
      sales: 5,
      level: 'bronze',
    });
    // Yorumu yetersiz mağaza: puan yok; "Yüksek puanlı" süzgecine de girmez.
    expect(cards.find((c) => c.title === 'Yeşil terlik')!.store).toMatchObject({
      rating: null,
      reviewCount: 2,
      verified: false,
      fast: false,
    });

    expect(await titles('topRated=true')).toEqual(['Kırmızı koşu ayakkabısı', 'Mavi bot']);
    expect(await titles('fast=true')).toEqual(['Kırmızı koşu ayakkabısı', 'Mavi bot']);
    expect(await titles('freeShipping=true')).toEqual(['Kırmızı koşu ayakkabısı', 'Yeşil terlik']);
    expect(await titles('topRated=true&freeShipping=true')).toEqual(['Kırmızı koşu ayakkabısı']);

    expect(await titles(`seller=${slow.publicId}`)).toEqual(['Yeşil terlik']);
    expect(await titles(`seller=${top.publicId}&q=bot`)).toEqual(['Mavi bot']);
    expect(await titles(`seller=${slow.publicId}&topRated=true`)).toEqual([]);
    expect(await titles(`seller=bg_${slow.id}`)).toEqual([]);
    expect(await titles('seller=bozuk')).toEqual([]);

    await db().storeFollow.create({
      data: { userId: plain.user.id.replace(/^[a-z]{2}_/, ''), storeUserId: slow.id },
    });
    const featured = (await get('/v1/stores?size=5')).body.items as { slug: string }[];
    expect(featured.map((s) => s.slug)).toEqual(['yavas-magaza', 'yuksek-puan']);
    expect(featured[0]).toMatchObject({ followers: 1, rating: null, verified: false });

    expect((await get('/v1/stores/yuksek-puan')).body).toMatchObject({
      rating: 4.8,
      reviewCount: 4,
      verified: true,
      fast: true,
      sales: 5,
      level: 'bronze',
      followers: 0,
      listingCount: 2,
      collage: [],
    });
  });

  it('galerinin araçları mağaza ürünlerine karışmaz; sayfasında, kategoride ve aramada var', async () => {
    const plain = { kycLevel: 2, ratings: [], shipHours: null };
    const gallery = await shop({ slug: 'galeri', phone: '+905301120021', ...plain });
    await listing(gallery.id, 'Renault Clio', 'BUYER', CARS);
    await listing(gallery.id, 'Mavi bot', 'BUYER');
    await indexer.drain('TR', { refresh: true });

    expect(await titles('store=true')).toEqual(['Mavi bot']);
    expect(await titles(`store=true&category=${CARS}`)).toEqual(['Renault Clio']);
    expect(await titles('store=true&q=clio')).toEqual(['Renault Clio']);
    expect(await titles(`seller=${gallery.publicId}`)).toEqual(['Mavi bot', 'Renault Clio']);
    // Galeri mağaza olarak öne çıkar.
    const featured = (await get('/v1/stores?size=5')).body.items as { slug: string }[];
    expect(featured.map((s) => s.slug)).toContain('galeri');
  });

  it('mağazalar dünyasında oyun ve e-pin yok; kendi dünyasında ve aramada var', async () => {
    const plain = { kycLevel: 2, ratings: [], shipHours: null };
    const mixed = await shop({ slug: 'karma', phone: '+905301120011', ...plain });
    const epins = await shop({ slug: 'epin-dukkani', phone: '+905301120012', ...plain });
    await listing(mixed.id, 'Mavi bot', 'BUYER');
    await listing(mixed.id, 'Karma kod', 'BUYER', EPIN);
    await listing(epins.id, 'Valorant kod', 'BUYER', EPIN);
    await indexer.drain('TR', { refresh: true });
    const search = async (query: string) => {
      const { items, facets } = (await get(`/v1/search?${query}`)).body as {
        items: { title: string }[];
        facets: { categories: { id: string }[] };
      };
      return {
        titles: items.map((item) => item.title).sort(),
        categories: facets.categories.map((c) => c.id),
      };
    };
    const browse = await search('store=true');
    expect(browse.titles).toEqual(['Mavi bot']);
    expect(browse.categories).not.toContain(DIGITAL);
    // Oyun dünyasında "yalnızca mağazalar", metinle arama ve mağazanın kendi sayfası etkilenmez.
    expect((await search(`store=true&category=${DIGITAL}`)).titles).toEqual([
      'Karma kod',
      'Valorant kod',
    ]);
    expect((await search('store=true&q=valorant')).titles).toEqual(['Valorant kod']);
    expect((await search(`seller=${epins.publicId}`)).titles).toEqual(['Valorant kod']);

    const featured = (await get('/v1/stores?size=5')).body.items as { slug: string }[];
    expect(featured.map((s) => s.slug)).toEqual(['karma']);
  });

  it('çok satanlar ve fiyatı düşenler: gerçek satış ve gerçek fiyat geçmişi', async () => {
    const seller = await shop({
      slug: 'butik',
      phone: '+905301120021',
      kycLevel: 2,
      ratings: [],
      shipHours: null,
    });
    const plain = await withPhone(h, TR, 'tekil@example.com', '+905301120022');
    const plainId = plain.user.id.replace(/^[a-z]{2}_/, '');
    for (const title of ['Az satan', 'Çok satan', 'Satmayan'])
      await listing(seller.id, title, 'BUYER');
    await listing(plainId, 'Bireysel satış', 'BUYER');
    const idOf = async (title: string) =>
      (await db().listing.findFirstOrThrow({ where: { title }, select: { id: true } })).id;
    const sale = async (title: string, quantity: number, extra: object = {}) =>
      db().order.create({
        data: {
          listingId: await idOf(title),
          listingTitle: title,
          sellerId: seller.id,
          buyerId: randomUUID(),
          fulfillment: 'SHIPPING',
          status: 'COMPLETED',
          currency: 'TRY',
          quantity,
          itemMinor: 10_000n,
          shippingMinor: 0n,
          buyerTotalMinor: 10_000n,
          sellerCommissionMinor: 500n,
          sellerNetMinor: 9_500n,
          paymentDeadline: new Date(),
          stockReserved: true,
          ...extra,
        },
      });
    await db().listing.updateMany({ where: { sellerId: seller.id }, data: { stock: 20 } });
    await db().listing.updateMany({ where: { title: 'Az satan' }, data: { stock: 3 } });
    await sale('Az satan', 2, { status: 'PAID' });
    await sale('Çok satan', 3);
    const second = await sale('Çok satan', 1, { status: 'SHIPPED' });
    // Sayılmayanlar: ödenmemiş, iptal, iade, teslim edilmemiş kapıda ödeme, süresi geçmiş satış.
    await sale('Satmayan', 9, { status: 'PENDING_PAYMENT' });
    await sale('Satmayan', 9, { status: 'CANCELLED' });
    await sale('Satmayan', 9, { status: 'REFUNDED' });
    await sale('Satmayan', 9, { status: 'SHIPPED', fulfillment: 'CASH_ON_DELIVERY' });
    const old = await sale('Satmayan', 9, { createdAt: new Date(Date.now() - 91 * DAY) });
    await sale('Bireysel satış', 1, { sellerId: plainId, stockReserved: false });
    await indexer.drain('TR', { refresh: true });

    const cards = async (query: string) =>
      (await get(`/v1/search?${query}`)).body.items as Record<string, unknown>[];
    const best = await cards('store=true&sort=bestselling');
    expect(best.map((c) => [c.title, c.soldCount, c.stock])).toEqual([
      ['Çok satan', 4, { left: null }],
      ['Az satan', 2, { left: 3 }],
    ]);
    // Bireysel satıcının kartında mağaza bilgisi yok.
    const single = (await cards('q=bireysel')).find((c) => c.title === 'Bireysel satış')!;
    expect(single).not.toHaveProperty('soldCount');

    // İade edilen siparişin adedi kendiliğinden düşer.
    await db().order.update({ where: { id: second.id }, data: { status: 'REFUNDED' } });
    await indexer.drain('TR', { refresh: true });
    expect((await cards('store=true&sort=bestselling')).map((c) => c.soldCount)).toEqual([3, 2]);

    const dropped = async (title: string, daysAgo: number, from: bigint, to: bigint) => {
      const listingId = await idOf(title);
      await db().listing.update({
        where: { id: listingId },
        data: { priceMinor: to, publishedAt: new Date(Date.now() - 60 * DAY) },
      });
      await db().listingPriceChange.create({
        data: {
          listingId,
          oldPriceMinor: from,
          newPriceMinor: to,
          createdAt: new Date(Date.now() - daysAgo * DAY),
        },
      });
    };
    await dropped('Az satan', 2, 150_000n, 120_000n);
    await dropped('Çok satan', 20, 150_000n, 120_000n);
    await dropped('Satmayan', 2, 150_000n, 160_000n);
    await dropped('Bireysel satış', 2, 150_000n, 100_000n);
    await indexer.drain('TR', { refresh: true });
    const drops = await cards('store=true&priceDrop=true');
    expect(drops.map((c) => [c.title, c.previousPrice])).toEqual([
      ['Az satan', { amountMinor: 150_000, currency: 'TRY' }],
    ]);
    // Haftanın fırsatları (ADR-0131): bireysel satıcı da girer, en büyük düşüş başta; fotoğrafsız yok.
    const deals = async (query = '') => (await get(`/v1/search/deals${query}`)).body;
    expect((await deals()).items).toEqual([]);
    for (const title of ['Az satan', 'Çok satan', 'Satmayan', 'Bireysel satış']) {
      await db().listingPhoto.create({
        data: {
          listingId: await idOf(title),
          sortOrder: 0,
          status: 'READY',
          publicKey: `public/${title}`,
        },
      });
    }
    await indexer.reindex('TR');
    const found = await deals();
    expect(found).toMatchObject({
      total: 2,
      best: 33,
      worlds: { classifieds: 0, secondhand: 2, stores: 1, games: 0 },
    });
    expect(
      found.items.map((c: { title: string; previousPrice: unknown }) => [c.title, c.previousPrice]),
    ).toEqual([
      ['Bireysel satış', { amountMinor: 150_000, currency: 'TRY' }],
      ['Az satan', { amountMinor: 150_000, currency: 'TRY' }],
    ]);
    const inStores = await deals('?world=stores&distinct=true');
    expect(inStores.items.map((c: { title: string }) => c.title)).toEqual(['Az satan']);
    expect(inStores).toMatchObject({ total: 1, worlds: { secondhand: 2 } });

    const detail = async (title: string) =>
      (await get(`/v1/listings/${await idOf(title)}`)).body.previousPrice;
    expect(await detail('Az satan')).toEqual({ amountMinor: 150_000, currency: 'TRY' });
    expect(await detail('Çok satan')).toBeNull();

    await request(h.app.getHttpServer())
      .get('/v1/search?sort=bestselling')
      .set('Host', TR)
      .expect(400);

    // Günlük tazeleme yalnızca penceresi yeni dolan ilanları kuyruğa koyar.
    await indexer.drain('TR');
    await h.app.get(StoreShelvesService).refresh('TR');
    const queued = await db().searchOutbox.findMany({
      where: { processedAt: null },
      select: { entityId: true },
    });
    expect(queued.map((q) => q.entityId).sort()).toEqual(
      [old.listingId, await idOf('Çok satan')].sort(),
    );
  });

  it('önbellek doluyken açılan mağazanın sinyali beklemeden gelir', async () => {
    const first = { slug: 'ilk-magaza', phone: '+905301120005', kycLevel: 2, ratings: [] };
    await shop({ ...first, shipHours: null });
    expect((await get('/v1/stores/ilk-magaza')).body.verified).toBe(true);
    await shop({ ...first, slug: 'yeni-magaza', phone: '+905301120006', shipHours: null });
    expect((await get('/v1/stores/yeni-magaza')).body.verified).toBe(true);
  });

  it('aboneliği biten mağaza ne öne çıkar ne süzgece girer', async () => {
    const ended = await shop({
      slug: 'bitmis-magaza',
      phone: '+905301120004',
      kycLevel: 3,
      ratings: [5, 5, 5],
      shipHours: 2,
      endsIn: -DAY,
    });
    await listing(ended.id, 'Eski mağaza ürünü', 'SELLER');
    await indexer.drain('TR', { refresh: true });

    expect((await get('/v1/stores')).body.items).toEqual([]);
    expect(await titles('topRated=true')).toEqual([]);
    expect(await titles('fast=true')).toEqual([]);
    const [card] = (await get('/v1/search?freeShipping=true')).body.items;
    expect(card.store).toBeNull();
  });
});

describe('mağaza bölümleri (giydirme d4)', () => {
  it('bölüm bütün kategorilerini getirir; sayımlar bölümün seçenekleri; kapalı kategori düşer', async () => {
    const store = await shop({
      slug: 'bolum-magazasi',
      phone: '+905301120007',
      kycLevel: 2,
      ratings: [],
      shipHours: null,
    });
    const LIPS = stableId('category:cosmetics.makeup.lips');
    const TOYS = stableId('category:secondHand.hobby.toyTypes.dolls');
    await listing(store.id, 'Kadın sneaker', 'BUYER');
    await listing(store.id, 'Mat ruj', 'BUYER', LIPS);
    await listing(store.id, 'Bez bebek', 'BUYER', TOYS);
    await indexer.drain('TR', { refresh: true });

    expect(await titles('store=true&department=women')).toEqual(['Kadın sneaker', 'Mat ruj']);
    expect(await titles('store=true&department=cosmetics')).toEqual(['Mat ruj']);
    expect(await titles('store=true&department=kids')).toEqual(['Bez bebek']);
    const women = (await get('/v1/search?store=true&department=women')).body;
    expect(women.facets.categories).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: SHOES, name: 'Spor ayakkabı', count: 1 }),
      ]),
    );
    const roots = women.facets.categories.map((c: { name: string }) => c.name);
    expect(roots).not.toContain('Moda');

    const cosmetics = stableId('category:cosmetics');
    await db().category.update({ where: { id: cosmetics }, data: { enabled: false } });
    h.app.get(CatalogService).invalidate('TR');
    try {
      expect(await titles('store=true&department=women')).toEqual(['Kadın sneaker']);
      expect(await titles('store=true&department=cosmetics')).toEqual([]);
    } finally {
      await db().category.update({ where: { id: cosmetics }, data: { enabled: true } });
      h.app.get(CatalogService).invalidate('TR');
    }
  });
});
