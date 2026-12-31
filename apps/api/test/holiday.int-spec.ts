import { decodeId } from '@argus/types';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { HolidayService } from '../src/holiday/holiday.service.js';
import { withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Tatil modu (ADR-0136): ilanın satışı durur, arama dizini kuyruğa yazılır, tatilde favoriye
 * ekleyene dönüşte bir kez haber verilir (gerçek veritabanı ve tetikleyici).
 */
const TR = 'tr.localhost';
const DAY = 86_400_000;

let h: Harness;
let seller: Session;
let early: Session;
let buyer: Session;
let blocked: Session;
let listingId: string;
const db = () => h.databases.db('TR');
const uuid = (session: Session) => decodeId(session.user.id)!.uuid;
const call = (method: 'get' | 'put' | 'delete', as: Session, path: string, body?: object) =>
  request(h.app.getHttpServer())
    [method](path)
    .set({ Authorization: `Bearer ${as.accessToken}`, Host: TR })
    .send(body);
const day = (days: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(
    new Date(Date.now() + days * DAY),
  );
const back = (session: Session) =>
  db().notification.findMany({ where: { userId: uuid(session), type: 'sellerBack' } });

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
  early = await withPhone(h, TR, 'erken@example.com', '+905321234568');
  buyer = await withPhone(h, TR, 'alici@example.com', '+905321234569');
  blocked = await withPhone(h, TR, 'engelli@example.com', '+905321234570');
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
      expiresAt: new Date(Date.now() + 30 * DAY),
      attributes: {},
    },
  });
  listingId = row.id;
});

describe('tatil modu', () => {
  it('başlar, ilanda ve profilde görünür, dizin kuyruğa yazılır; dönüşte favoriye ekleyen haber alır', async () => {
    const favorite = (as: Session) =>
      call('put', as, `/v1/me/favorites/${listingId}`, {}).expect(200);
    await favorite(early);
    await db().searchOutbox.deleteMany();

    const started = await call('put', seller, '/v1/me/holiday', { day: day(3) }).expect(200);
    expect(started.body).toMatchObject({ returnDay: day(3), listings: 1, openOrders: 0 });
    expect(await db().searchOutbox.count()).toBeGreaterThan(0);

    const view = await call('get', buyer, `/v1/listings/${listingId}`).expect(200);
    expect(view.body.awayUntil).toBe(started.body.until);
    const profile = await call('get', buyer, `/v1/users/${seller.user.id}`).expect(200);
    expect(profile.body.awayUntil).toBe(started.body.until);

    await favorite(buyer);
    await favorite(blocked);
    await db().userBlock.create({
      data: { blockerId: uuid(seller), blockedId: uuid(blocked), blockedMarket: 'TR' },
    });

    const holidays = h.app.get(HolidayService);
    expect(await holidays.end('TR')).toBe(0);
    await call('delete', seller, '/v1/me/holiday').expect(200);
    const open = await call('get', buyer, `/v1/listings/${listingId}`).expect(200);
    expect(open.body.awayUntil).toBeNull();
    expect(await holidays.end('TR')).toBe(1);
    expect(await holidays.end('TR')).toBe(0);

    // Tatilden önce ekleyen ve engelli alıcı haber almaz.
    expect(await back(early)).toHaveLength(0);
    expect(await back(blocked)).toHaveLength(0);
    const [notice, ...rest] = await back(buyer);
    expect(rest).toHaveLength(0);
    expect(notice!.data).toMatchObject({
      listing: `siyah-deri-bot-${listingId}`,
      listingTitle: 'Siyah deri bot',
      seller: 'Test Kullanıcı',
    });
    expect(await db().user.findUnique({ where: { id: uuid(seller) } })).toMatchObject({
      awayUntil: null,
      awaySince: null,
    });
  });

  it('bugün ve geçersiz gün 400', async () => {
    await call('put', seller, '/v1/me/holiday', { day: day(0) }).expect(400);
    await call('put', seller, '/v1/me/holiday', { day: 'yarın' }).expect(400);
    expect((await call('get', seller, '/v1/me/holiday').expect(200)).body.until).toBeNull();
  });
});
