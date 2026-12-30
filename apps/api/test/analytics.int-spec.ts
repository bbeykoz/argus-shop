import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AnalyticsRollupService } from '../src/analytics/analytics-rollup.service.js';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { localDate } from '../src/orders/deadlines.js';
import { signedUp, staffSession, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 8k uçtan uca: analitik panosu (ADR-0063). Aktif kullanıcı ve ilan görüntüleme sayımı,
 * saatlik özet, pano toplamları, huni, kategori kırılımı ve yetki (gerçek veritabanı ve Redis).
 */
const TR = 'tr.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');
const FASHION = stableId('category:fashion');
/** Moda dökümünde ilanın sayıldığı doğrudan alt kategori (yaprak bir alt seviyede; giydirme c2). */
const SHOES_BRANCH = stableId('category:fashion.shoes');

let h: Harness;
const http = () => request(h.app.getHttpServer());
const bearer = (token: string) => ({ Authorization: `Bearer ${token}`, Host: TR });
const uuid = (session: Session) => session.user.id.replace(/^[a-z]{2}_/, '');
const db = () => h.databases.db('TR');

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

async function listing(seller: Session, status: 'ACTIVE' | 'DRAFT' = 'ACTIVE') {
  const row = await db().listing.create({
    data: {
      id: randomUUID(),
      sellerId: uuid(seller),
      categoryId: SHOES,
      status,
      title: 'Az kullanılmış spor ayakkabı',
      description: 'Bir kez giyildi, kutusuyla birlikte gönderilir.',
      originalLocale: 'tr',
      priceMinor: 100_000n,
      currency: 'TRY',
      publishedAt: status === 'ACTIVE' ? new Date() : null,
    },
  });
  return row.id;
}

async function paidOrder(listingId: string, seller: Session, buyer: Session) {
  await db().order.create({
    data: {
      listingId,
      listingTitle: 'Az kullanılmış spor ayakkabı',
      sellerId: uuid(seller),
      buyerId: uuid(buyer),
      fulfillment: 'SHIPPING',
      status: 'PAID',
      currency: 'TRY',
      itemMinor: 100_000n,
      buyerTotalMinor: 104_990n,
      sellerCommissionMinor: 5_000n,
      sellerNetMinor: 95_000n,
      paymentDeadline: new Date(Date.now() + 3_600_000),
      paidAt: new Date(),
    },
  });
}

describe('Analitik panosu', () => {
  it('sayım, özet ve pano: aktif kullanıcı, görüntüleme, huni ve kategori', async () => {
    const seller = await signedUp(h, TR, 'satici@example.com');
    const buyer = await signedUp(h, TR, 'alici@example.com');
    // Mesajlaşma telefonu doğrulanmış hesaba açık (KYC 1).
    await db().user.update({ where: { id: uuid(buyer) }, data: { kycLevel: 1 } });
    const finance = await staffSession(h, 'finans@example.com', ['FINANCE'], ['TR']);
    const listingId = await listing(seller);
    const draft = await listing(seller, 'DRAFT');

    // Giriş yapmış istekler aktif kullanıcıdır.
    await http().get('/v1/me').set(bearer(seller.accessToken)).expect(200);
    await http().get('/v1/me').set(bearer(buyer.accessToken)).expect(200);

    // Görüntüleme: yayındaki ilan sayılır, taslak ve geçersiz kimlik sayılmaz.
    for (let i = 0; i < 4; i += 1) {
      await http()
        .post('/v1/analytics/listing-views')
        .set('Host', TR)
        .send({ listingId })
        .expect(202, { counted: true });
    }
    await http()
      .post('/v1/analytics/listing-views')
      .set('Host', TR)
      .send({ listingId: draft })
      .expect(202, { counted: false });
    await http()
      .post('/v1/analytics/listing-views')
      .set('Host', TR)
      .send({ listingId: 'abc' })
      .expect(400);

    await http()
      .post('/v1/conversations')
      .set(bearer(buyer.accessToken))
      .send({ listingId, text: 'Merhaba, 42 numara mı?' })
      .expect(201);
    await paidOrder(listingId, seller, buyer);

    const overview = await http()
      .get('/v1/admin/tr/analytics')
      .set(bearer(finance))
      .query({ category: FASHION })
      .expect(200);
    const today = localDate(new Date(), 'Europe/Istanbul');
    expect(overview.body).toMatchObject({
      enabled: true,
      currency: 'TRY',
      range: { to: today },
      category: { id: FASHION },
      totals: {
        listings: 1,
        views: 4,
        conversations: 1,
        orders: 1,
        gmvMinor: 100_000,
        newUsers: 3,
      },
      funnel: { views: 4, conversations: 1, orders: 1, viewToConversationBp: 2500 },
    });
    // Satıcı, alıcı ve finans görevlisi giriş yapmış istek attı.
    expect(overview.body.totals.activeUsersPeak).toBe(3);
    expect(overview.body.monthlyUsers).toBe(3);
    expect(overview.body.daily).toHaveLength(30);
    const shoes = overview.body.categories.find((c: { id: string }) => c.id === SHOES_BRANCH);
    expect(shoes).toMatchObject({ views: 4, listings: 1, orders: 1, gmvMinor: 100_000 });

    // Saatlik özet Redis'teki sayıları tabloya yazar; Redis boşalınca tablodan okunur.
    await h.app.get(AnalyticsRollupService).rollup('TR');
    expect(
      await db().analyticsViewDay.findMany({ select: { categoryId: true, views: true } }),
    ).toEqual([{ categoryId: SHOES, views: 4 }]);
    expect(
      await db().analyticsActiveDay.findUnique({
        where: { day: new Date(`${today}T00:00:00Z`) },
        select: { users: true, monthlyUsers: true },
      }),
    ).toEqual({ users: 3, monthlyUsers: 3 });
    await (await h.redis.ready()).flushdb();
    const fromTable = await http().get('/v1/admin/tr/analytics').set(bearer(finance)).expect(200);
    expect(fromTable.body.totals).toMatchObject({ views: 4, activeUsersPeak: 3 });
    // Özet tekrar çalışınca (Redis boş) kayıtlı değer korunur.
    await h.app.get(AnalyticsRollupService).rollup('TR');
    expect(await db().analyticsViewDay.findFirst({ select: { views: true } })).toEqual({
      views: 4,
    });
  });

  it('satıcının özeti: kendi ilanlarının görüntülenmesi, favorisi, mesajı ve satışı', async () => {
    const seller = await signedUp(h, TR, 'satici@example.com');
    const other = await signedUp(h, TR, 'baska-satici@example.com');
    const buyer = await signedUp(h, TR, 'alici@example.com');
    await db().user.update({ where: { id: uuid(buyer) }, data: { kycLevel: 1 } });
    const listingId = await listing(seller);
    const quiet = await listing(seller);
    await listing(seller, 'DRAFT');
    const foreign = await listing(other);
    for (const id of [listingId, listingId, listingId, foreign]) {
      await http()
        .post('/v1/analytics/listing-views')
        .set('Host', TR)
        .send({ listingId: id })
        .expect(202);
    }
    await db().favorite.create({ data: { userId: uuid(buyer), listingId } });
    await http()
      .post('/v1/conversations')
      .set(bearer(buyer.accessToken))
      .send({ listingId, text: 'Merhaba, hâlâ satılık mı?' })
      .expect(201);
    await paidOrder(listingId, seller, buyer);
    await h.app.get(AnalyticsRollupService).rollup('TR');

    await http().get('/v1/me/seller-summary').set('Host', TR).expect(401);
    const res = await http()
      .get('/v1/me/seller-summary')
      .set(bearer(seller.accessToken))
      .query({ days: '7' })
      .expect(200);
    const today = localDate(new Date(), 'Europe/Istanbul');
    const counts = { views: 3, favorites: 1, conversations: 1, orders: 1, netMinor: 95_000 };
    expect(res.body).toMatchObject({ enabled: true, days: 7, currency: 'TRY', totals: counts });
    expect(res.body.daily).toHaveLength(7);
    expect(res.body.daily.at(-1)).toEqual({ day: today, ...counts });
    // Taslak listede yok; hiç görülmeyen yayındaki ilan sonda.
    expect(res.body.listings.map((l: { id: string }) => l.id)).toEqual([listingId, quiet]);
    expect(res.body.listings[0]).toMatchObject({ ...counts, status: 'ACTIVE', tip: 'PHOTOS' });

    // Silinen ilanın sayısı da silinir; özet işi bozulmaz.
    await db().listing.delete({ where: { id: foreign } });
    await h.app.get(AnalyticsRollupService).rollup('TR');
    expect(await db().listingViewDay.count()).toBe(1);
  });

  it('yalnızca FINANCE ve ADMIN; yetkisiz market ve kullanıcı reddedilir', async () => {
    const user = await signedUp(h, TR, 'kullanici@example.com');
    const support = await staffSession(h, 'destek@example.com', ['SUPPORT'], ['TR']);
    const bgFinance = await staffSession(h, 'finans-bg@example.com', ['FINANCE'], ['BG']);
    const admin = await staffSession(h, 'yonetici@example.com', ['ADMIN'], ['TR']);
    await http().get('/v1/admin/tr/analytics').expect(401);
    await http().get('/v1/admin/tr/analytics').set(bearer(user.accessToken)).expect(403);
    await http().get('/v1/admin/tr/analytics').set(bearer(support)).expect(403);
    await http().get('/v1/admin/tr/analytics').set(bearer(bgFinance)).expect(403);
    const res = await http()
      .get('/v1/admin/tr/analytics')
      .set(bearer(admin))
      .query({ from: '2026-01-01', to: '2026-12-31' })
      .expect(200);
    // En uzun dönem 90 gün.
    expect(res.body.daily).toHaveLength(90);
  });
});
