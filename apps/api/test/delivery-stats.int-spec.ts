import { randomUUID } from 'node:crypto';
import type { Client } from '@elastic/elasticsearch';
import request from 'supertest';
import { applyMarketOverrides, getMarketConfig } from '@argus/config';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { SearchIndexService } from '../src/search/search-index.service.js';
import { SearchIndexer } from '../src/search/search-indexer.service.js';
import { withPhone } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Giydirme e2 (ADR-0107): teslim süresi gerçek siparişlerden. Kartta ve ilan sayfasında ortanca,
 * "Son teslimatlar" bandında kişi, ilan ve sipariş kimliği olmadan son teslimler.
 */
const TR = 'tr.localhost';
const EPIN = stableId('category:digital.epin');
const GIFT = stableId('category:digital.giftCards');
const SHOES = stableId('category:fashion.shoes.women.sneakers');
const SECOND = 1000;
const DAY = 86_400 * SECOND;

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

async function seller(email: string, phone: string): Promise<string> {
  const session = await withPhone(h, TR, email, phone);
  return session.user.id.replace(/^[a-z]{2}_/, '');
}

async function listing(
  sellerId: string,
  title: string,
  attributes: object,
  categoryId = EPIN,
): Promise<string> {
  const digital = categoryId !== SHOES;
  const row = await db().listing.create({
    data: {
      sellerId,
      categoryId,
      title,
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      currency: 'TRY',
      priceMinor: 25_000n,
      status: 'ACTIVE',
      delivery: digital ? ['DIGITAL'] : ['SHIPPING'],
      safePayment: true,
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 30 * DAY),
      attributes,
    },
  });
  return row.id;
}

/** `seconds` saniyede teslim edilmiş dijital sipariş; `ago`: teslimden bu yana saniye. */
async function delivered(
  sellerId: string,
  listingId: string,
  seconds: number,
  extra: Record<string, unknown> & { readonly ago?: number } = {},
) {
  const { ago = 3600, ...data } = extra;
  const deliveredAt = new Date(Date.now() - ago * SECOND);
  const paidAt = new Date(deliveredAt.getTime() - seconds * SECOND);
  return db().order.create({
    data: {
      listingId,
      listingTitle: 'Test',
      sellerId,
      buyerId: randomUUID(),
      fulfillment: 'DIGITAL',
      digitalDelivery: 'INSTANT',
      status: 'COMPLETED',
      currency: 'TRY',
      itemMinor: 10_000n,
      shippingMinor: 0n,
      buyerTotalMinor: 10_000n,
      sellerCommissionMinor: 500n,
      sellerNetMinor: 9_500n,
      paymentDeadline: new Date(),
      createdAt: paidAt,
      paidAt,
      deliveredAt,
      ...data,
    },
  });
}

const VALORANT = { deliveryType: 'instant', game: 'valorant', denomination: '1000 VP' };

describe('teslim süresi', () => {
  it('ortanca ilanın siparişlerinden, azsa satıcının aynı türdekilerinden; az veri gösterilmez', async () => {
    const shop = await seller('hizli@example.com', '+905301120031');
    const other = await seller('yeni@example.com', '+905301120032');
    const busy = await listing(shop, 'Çok satan kod', VALORANT);
    const fresh = await listing(shop, 'Yeni kod', VALORANT);
    const manual = await listing(shop, 'Elle teslim', { ...VALORANT, deliveryType: 'manual' });
    const card = await listing(
      shop,
      'Hediye kartı',
      { deliveryType: 'instant', game: 'steam' },
      GIFT,
    );
    const empty = await listing(other, 'Satışsız kod', VALORANT);
    const shoes = await listing(shop, 'Ayakkabı', {}, SHOES);

    // Tek gecikmiş sipariş ortancayı bozmaz.
    for (const seconds of [10, 40, 7200]) await delivered(shop, busy, seconds);
    await delivered(shop, fresh, 20, { status: 'DELIVERED' });
    await delivered(shop, card, 5);
    await delivered(shop, manual, 600, { digitalDelivery: 'MANUAL' });
    // Sayılmayanlar: iade, uyuşmazlık, aracılı devir, dönemin dışındaki teslim.
    await delivered(shop, busy, 1, { status: 'REFUNDED' });
    await delivered(shop, busy, 1, { status: 'DISPUTED' });
    await delivered(shop, busy, 1, { mediated: true });
    await delivered(shop, busy, 1, { ago: 31 * 86_400 });
    // Kısmi iadeyle kapanan uyuşmazlıklar: sipariş "tamamlandı" olsa da sayılmaz.
    for (let i = 0; i < 3; i += 1) {
      await db().dispute.create({
        data: {
          orderId: (await delivered(shop, busy, 1)).id,
          buyerId: randomUUID(),
          sellerId: shop,
          reason: 'NOT_WORKING',
          description: 'Kod çalışmadı.',
          status: 'RESOLVED',
          responseDeadline: new Date(),
        },
      });
    }
    await db().review.create({
      data: {
        orderId: (await delivered(shop, busy, 40)).id,
        sellerId: shop,
        buyerId: randomUUID(),
        rating: 5,
        locale: 'tr',
      },
    });
    await indexer.drain('TR', { refresh: true });

    const { items } = (await get('/v1/search?size=24')).body as {
      items: { title: string; deliveryTime?: unknown }[];
    };
    const byTitle = Object.fromEntries(items.map((item) => [item.title, item.deliveryTime]));
    expect(byTitle).toEqual({
      'Çok satan kod': { instant: true, medianSeconds: 40 },
      // Kendi siparişi yetmez: satıcının aynı türdeki beş teslimi (10, 20, 40, 40, 7200).
      'Yeni kod': { instant: true, medianSeconds: 40 },
      'Elle teslim': { instant: false, medianSeconds: null },
      'Hediye kartı': { instant: true, medianSeconds: null },
      'Satışsız kod': { instant: true, medianSeconds: null },
      Ayakkabı: undefined,
    });
    // Puan az yorumda yazılmaz (yorum kuralı); ad ilan sayfasındaki görünen addır.
    expect(items.find((item) => item.title === 'Çok satan kod')).toMatchObject({
      seller: { name: 'Test Kullanıcı', rating: null, reviewCount: 1, sales: 11, level: 'bronze' },
      game: { value: 'valorant', name: 'Valorant', imageUrl: null },
      category: 'E-pin',
    });
    expect(items.find((item) => item.title === 'Ayakkabı')).not.toHaveProperty('seller');

    expect((await get(`/v1/listings/${busy}`)).body.deliveryTime).toEqual({
      instant: true,
      medianSeconds: 40,
    });
    // Satılabilir adet: kodlu ilanda satıştaki kodlar, elle teslimde satıcının stoğu, diğerinde yok.
    await db().listing.update({ where: { id: manual }, data: { stock: 4 } });
    expect((await get(`/v1/listings/${busy}`)).body.digitalStock).toBe(0);
    expect((await get(`/v1/listings/${manual}`)).body).toMatchObject({
      digitalStock: 4,
      expiresAt: expect.any(String),
    });
    expect((await get(`/v1/listings/${shoes}`)).body.digitalStock).toBeNull();
    expect((await get(`/v1/listings/${empty}`)).body.deliveryTime).toEqual({
      instant: true,
      medianSeconds: null,
    });
  });

  it('son teslimatlar: yeniden eskiye, kimliksiz; oyuna göre süzülür, az veride boş', async () => {
    const shop = await seller('hizli@example.com', '+905301120031');
    const vp = await listing(shop, 'Kod', VALORANT);
    const steam = await listing(shop, 'Kart', { deliveryType: 'instant', game: 'steam' }, GIFT);
    await delivered(shop, vp, 38, { ago: 60 });
    await delivered(shop, steam, 5, { ago: 600 });
    await delivered(shop, vp, 1, { ago: 30, status: 'REFUNDED' });

    const recent = async (query = '') =>
      (await get(`/v1/digital/recent-deliveries${query}`)).body.items as Record<string, unknown>[];
    expect(await recent()).toEqual([]);

    await delivered(shop, vp, 90, { ago: 1200 });
    const items = await recent();
    expect(items.map((item) => [item.game, item.category, item.seconds])).toEqual([
      ['Valorant', 'E-pin', 38],
      ['Steam', 'Hediye Kartı', 5],
      ['Valorant', 'E-pin', 90],
    ]);
    for (const item of items)
      expect(Object.keys(item).sort()).toEqual(['category', 'deliveredAt', 'game', 'seconds']);
    expect(await recent('?game=valorant')).toEqual([]);

    await delivered(shop, vp, 12, { ago: 5000 });
    expect((await recent('?game=valorant')).map((item) => item.seconds)).toEqual([38, 90, 12]);
  });

  it('en az teslimat ayarı banttaki satır sayısından büyükken de bant görünür', async () => {
    const { digital } = getMarketConfig('TR');
    const raised = applyMarketOverrides('TR', {
      digital: { deliveryStats: { ...digital.deliveryStats, minOrders: 15 } },
    });
    expect(raised.ok).toBe(true);
    try {
      const shop = await seller('hizli@example.com', '+905301120031');
      const vp = await listing(shop, 'Kod', VALORANT);
      for (let i = 0; i < 14; i += 1) await delivered(shop, vp, 30);
      const recent = async () =>
        (await get('/v1/digital/recent-deliveries')).body.items as unknown[];
      expect(await recent()).toEqual([]);
      await delivered(shop, vp, 30);
      expect(await recent()).toHaveLength(12);
    } finally {
      applyMarketOverrides('TR', {});
    }
  });
});
