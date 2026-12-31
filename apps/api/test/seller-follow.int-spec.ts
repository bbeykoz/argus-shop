import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { StoreFollowDigestService } from '../src/stores/store-follow-digest.service.js';
import { withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Rakip farkı 5 (ADR-0133): mağazası olmayan satıcının takibi. Takipçi sayısı profilde, akış satıcı
 * başına sınırlı, engelleme iki yönde geçerli, mağaza ve satıcı tek günlük özette.
 */
const TR = 'tr.localhost';
const SHOES = stableId('category:fashion.shoes.women.sneakers');
const DAY = 86_400_000;

let h: Harness;
const db = () => h.databases.db('TR');
const uuidOf = (session: Session) => session.user.id.replace(/^[a-z]{2}_/, '');

beforeAll(async () => {
  h = await createHarness({ LISTING_REVIEW_MODE: 'auto', OCR_ENABLED: 'false' });
  await h.app.get(CatalogSeeder).seed('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

const send = (method: 'get' | 'put' | 'delete', path: string, session: Session, status: number) =>
  request(h.app.getHttpServer())
    [method](path)
    .set('Host', TR)
    .set('Authorization', `Bearer ${session.accessToken}`)
    .expect(status)
    .then((response) => response.body);

const listing = (sellerId: string, title: string, publishedAt: Date) =>
  db().listing.create({
    data: {
      sellerId,
      categoryId: SHOES,
      title,
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      currency: 'TRY',
      priceMinor: 1_500_00n,
      status: 'ACTIVE',
      publishedAt,
    },
  });

const store = async (userId: string, slug: string, name: string) => {
  await db().store.create({ data: { userId, slug, name } });
  await db().storeSubscription.create({
    data: {
      userId,
      plan: 'gallery',
      startsAt: new Date(Date.now() - DAY),
      endsAt: new Date(Date.now() + 30 * DAY),
      renewMonths: 1,
    },
  });
};

it('takip, sayı, liste ve akış; engellenen satıcının ilanı gelmez', async () => {
  const seller = await withPhone(h, TR, 'satici@example.com', '+905301120001');
  const other = await withPhone(h, TR, 'diger@example.com', '+905301120002');
  const buyer = await withPhone(h, TR, 'alici@example.com', '+905301120003');
  const path = `/v1/users/${seller.user.id}/follow`;

  await send('put', path, buyer, 204);
  await send('put', path, buyer, 204);
  await send('put', `/v1/users/${other.user.id}/follow`, buyer, 204);
  expect(await send('get', path, buyer, 200)).toEqual({ following: true });
  expect(await db().sellerFollow.count()).toBe(2);
  const profile = await request(h.app.getHttpServer()).get(`/v1/users/${seller.user.id}`);
  expect(profile.body.followers).toBe(1);
  await send('put', path, seller, 400);
  await request(h.app.getHttpServer()).put(path).set('Host', TR).expect(401);

  // Satıcı başına en çok dört ilan; en yeni önce.
  for (let i = 0; i < 6; i += 1) {
    await listing(uuidOf(seller), `Ayakkabı ${i}`, new Date(Date.now() - (i + 2) * 60_000));
  }
  await listing(uuidOf(other), 'Tek ayakkabı', new Date(Date.now() - 60_000));
  const titles = async () =>
    ((await send('get', '/v1/me/followed-listings', buyer, 200)).items as { title: string }[]).map(
      (item) => item.title,
    );
  expect(await titles()).toEqual([
    'Tek ayakkabı',
    'Ayakkabı 0',
    'Ayakkabı 1',
    'Ayakkabı 2',
    'Ayakkabı 3',
  ]);
  await db().userBlock.create({
    data: { blockerId: uuidOf(other), blockedMarket: 'TR', blockedId: uuidOf(buyer) },
  });
  expect(await titles()).not.toContain('Tek ayakkabı');

  expect((await send('get', '/v1/me/followed-sellers', buyer, 200)).items).toContainEqual(
    expect.objectContaining({ id: seller.user.id, listingCount: 6, active: true }),
  );
  await send('delete', path, buyer, 204);
  await send('delete', path, buyer, 204);
  expect(await send('get', path, buyer, 200)).toEqual({ following: false });
});

it('özet: mağaza ve satıcı tek bildirimde; ikisi de takip edilen satıcı bir kez', async () => {
  const seller = await withPhone(h, TR, 'satici2@example.com', '+905301120004');
  const shop = await withPhone(h, TR, 'magaza@example.com', '+905301120005');
  const buyer = await withPhone(h, TR, 'alici2@example.com', '+905301120006');
  await send('put', `/v1/users/${seller.user.id}/follow`, buyer, 204);
  // Satıcı takip edildikten sonra mağaza açar; mağazası da takip edilir.
  await send('put', `/v1/users/${shop.user.id}/follow`, buyer, 204);
  await store(uuidOf(shop), 'kosu-dunyasi', 'Koşu Dünyası');
  await send('put', '/v1/stores/kosu-dunyasi/follow', buyer, 204);
  const now = new Date(Date.now() + 60_000);
  await listing(uuidOf(seller), 'Az giyilmiş bot', new Date(now.getTime() - 30_000));
  await listing(uuidOf(shop), 'Koşu ayakkabısı', new Date(now.getTime() - 20_000));

  const digest = h.app.get(StoreFollowDigestService);
  expect(await digest.digest('TR', now)).toBe(1);
  const rows = await db().notification.findMany({
    where: { userId: uuidOf(buyer), type: 'storeNewListings' },
  });
  expect(rows).toHaveLength(1);
  expect(rows[0]!.data).toMatchObject({
    count: 2,
    stores: [{ slug: 'kosu-dunyasi', name: 'Koşu Dünyası', count: 1 }],
    sellers: [{ id: seller.user.id, name: 'Test Kullanıcı', count: 1 }],
  });
  expect(await digest.digest('TR', new Date(now.getTime() + 1_000))).toBe(0);
});
