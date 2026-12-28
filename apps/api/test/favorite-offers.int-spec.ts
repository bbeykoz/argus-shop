import { decodeId } from '@argus/types';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { FavoriteOffersService } from '../src/favorites/favorite-offers.service.js';
import { withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Rakip farkı 2 (ADR-0130): satıcı ilanı favorileyenlere süreli fiyat verir; yalnızca onlar görür
 * ve bildirim alır, kabul eden ödeme sayfasına kilitli tutarla gider (gerçek veritabanı).
 */
const TR = 'tr.localhost';

let h: Harness;
let seller: Session;
let buyer: Session;
let other: Session;
let listingId: string;
const db = () => h.databases.db('TR');
const uuid = (session: Session) => decodeId(session.user.id)!.uuid;
const call = (
  method: 'get' | 'post' | 'put' | 'delete',
  as: Session,
  path: string,
  body?: object,
) =>
  request(h.app.getHttpServer())
    [method](path)
    .set({ Authorization: `Bearer ${as.accessToken}`, Host: TR })
    .send(body);
const sellerPath = () => `/v1/me/listings/${listingId}/favorite-offer`;
const notifications = (session: Session, type: string) =>
  db().notification.count({ where: { userId: uuid(session), type } });

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
  seller = await withPhone(h, TR, 'satici@example.com', '+905321234567');
  buyer = await withPhone(h, TR, 'alici@example.com', '+905321234568');
  other = await withPhone(h, TR, 'diger@example.com', '+905321234569');
  const row = await db().listing.create({
    data: {
      sellerId: uuid(seller),
      categoryId: stableId('category:fashion.shoes.women.sneakers'),
      title: 'Siyah deri bot',
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      currency: 'TRY',
      priceMinor: 100_000n,
      status: 'ACTIVE',
      safePayment: true,
      delivery: ['SHIPPING'],
      publishedAt: new Date(),
      expiresAt: new Date(Date.now() + 86_400_000),
      attributes: {},
    },
  });
  listingId = row.id;
});

describe('Favorilere özel fiyat', () => {
  it('favorileyen görür, kabul eder ve kilitli tutarla ödemeye gider', async () => {
    // Favorileyen yokken verilemez; başkasının ilanına da.
    await call('post', seller, sellerPath(), { amountMinor: 90_000 }).expect(409);
    await call('put', buyer, `/v1/me/favorites/${listingId}`, {}).expect(200);
    await call('get', buyer, sellerPath()).expect(404);
    const options = await call('get', seller, sellerPath()).expect(200);
    expect(options.body).toMatchObject({ audience: 1, bounds: { min: 50_000, max: 95_000 } });
    expect(JSON.stringify(options.body)).not.toContain(uuid(buyer));
    const mine = await call('get', seller, '/v1/me/listings').expect(200);
    expect(mine.body.items[0].favorites).toBe(1);

    await call('post', seller, sellerPath(), { amountMinor: 99_000 }).expect(400);
    const created = await call('post', seller, sellerPath(), { amountMinor: 90_000 }).expect(201);
    expect(created.body.recipients).toBe(1);
    await call('post', seller, sellerPath(), { amountMinor: 80_000 }).expect(409);

    // İki kez çalışan iş tek bildirim üretir.
    const offers = h.app.get(FavoriteOffersService);
    expect(await offers.deliver('TR', created.body.id)).toBe(1);
    expect(await offers.deliver('TR', created.body.id)).toBe(0);
    expect(await notifications(buyer, 'favoriteOffer')).toBe(1);

    // Tekliften sonra favorileyen özel fiyatı görmez ve kabul edemez.
    await call('put', other, `/v1/me/favorites/${listingId}`, {}).expect(200);
    const late = await call('get', other, `/v1/me/favorite-offers?ids=${listingId}`).expect(200);
    expect(late.body.items).toEqual([]);
    const accept = `/v1/me/favorite-offers/${created.body.id}/accept`;
    await call('post', other, accept).expect(409);

    const favorites = await call('get', buyer, '/v1/me/favorites').expect(200);
    expect(favorites.body.items[0].offer).toMatchObject({
      amount: { amountMinor: 90_000, currency: 'TRY' },
      accepted: null,
    });
    const [first, second] = await Promise.all([
      call('post', buyer, accept),
      call('post', buyer, accept),
    ]);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body).toEqual(first.body);
    expect(await db().offer.count({ where: { listingId } })).toBe(1);
    expect(await notifications(seller, 'offerAccepted')).toBe(1);

    const checkout = await call(
      'get',
      buyer,
      `/v1/offers/${first.body.checkoutOfferId}/checkout`,
    ).expect(200);
    expect(checkout.body.offer).toMatchObject({
      status: 'ACCEPTED',
      amount: { amountMinor: 90_000, currency: 'TRY' },
    });
    const chat = await call(
      'get',
      seller,
      `/v1/conversations/${first.body.conversationId}/messages`,
    ).expect(200);
    expect(
      chat.body.items.map((m: { kind: string; systemCode: string | null }) => [
        m.kind,
        m.systemCode,
      ]),
    ).toEqual([
      ['SYSTEM', 'favoriteOfferAccepted'],
      ['OFFER', null],
    ]);
  });

  it('satıcı durdurunca fiyat görünmez ve kabul edilemez', async () => {
    await call('put', buyer, `/v1/me/favorites/${listingId}`, {}).expect(200);
    const created = await call('post', seller, sellerPath(), { amountMinor: 90_000 }).expect(201);
    await call('delete', seller, sellerPath()).expect(204);
    const live = await call('get', buyer, `/v1/me/favorite-offers?ids=${listingId}`).expect(200);
    expect(live.body.items).toEqual([]);
    await call('post', buyer, `/v1/me/favorite-offers/${created.body.id}/accept`).expect(409);
  });
});
