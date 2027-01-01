import { getMarketConfig, viewingDays, zonedTime } from '@argus/config';
import { decodeId } from '@argus/types';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { ViewingsService } from '../src/viewings/viewings.service.js';
import { withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/** Ev gezme randevusu (ADR-0149) gerçek veritabanında: aç, al, yarış, hatırlat, iptal et. */
const TR = 'tr.localhost';
const HOME = stableId('category:realEstate.housing.sale');
const { timeZone } = getMarketConfig('TR');
const HOUR = 3_600_000;

let h: Harness;
const db = () => h.databases.db('TR');

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
  await h.reset();
}, 120_000);
afterAll(async () => {
  await h.reset();
  await db().$executeRawUnsafe('TRUNCATE "Listing" CASCADE');
  await h.close();
});

const call = (
  method: 'get' | 'post' | 'put' | 'delete',
  path: string,
  options: { readonly as?: Session; readonly body?: object } = {},
) =>
  request(h.app.getHttpServer())
    [method](path)
    .set({
      Host: TR,
      ...(options.as ? { Authorization: `Bearer ${options.as.accessToken}` } : {}),
    })
    .send(options.body);

it('saat açılır, tek kişi alır, not yalnızca ona görünür, hatırlatma bir kez gider', async () => {
  const seller = await withPhone(h, TR, 'evsahibi@example.com', '+905321234571');
  const buyer = await withPhone(h, TR, 'alici@example.com', '+905321234572');
  const other = await withPhone(h, TR, 'diger@example.com', '+905321234573');
  const home = await db().listing.create({
    data: {
      sellerId: decodeId(seller.user.id)!.uuid,
      categoryId: HOME,
      title: 'Kadıköy 3+1 daire',
      description: 'Gezme randevusu denemesi',
      originalLocale: 'tr',
      currency: 'TRY',
      status: 'ACTIVE',
      publishedAt: new Date(),
      priceMinor: 900_000_000n,
    },
  });
  const day = viewingDays(new Date(), timeZone, 4)[3]!;
  const times = ['10:00', '10:30', '11:00'].map((hour) =>
    zonedTime(day, hour, timeZone)!.toISOString(),
  );
  const plan = `/v1/me/viewings/listings/${home.id}`;
  await call('put', plan, { as: buyer, body: { times } }).expect(404);
  await call('put', plan, { as: seller, body: { times, note: 'Kapının önünde' } }).expect(204);

  const open = () => call('get', `/v1/listings/${home.id}/viewings`).expect(200);
  const { body } = await open();
  expect(body.slots.map((slot: { startsAt: string }) => slot.startsAt)).toEqual(times);
  expect(JSON.stringify(body)).not.toContain('Kapının');

  // Aynı saate iki kişi aynı anda: biri alır.
  const [first] = body.slots as { id: string }[];
  const results = await Promise.all(
    [buyer, other].map((as) => call('post', `/v1/me/viewings/${first!.id}`, { as })),
  );
  expect(results.map((result) => result.status).toSorted()).toEqual([204, 409]);
  const winner = results[0]!.status === 204 ? buyer : other;
  expect((await open()).body.slots).toHaveLength(2);

  const mine = await call('get', `/v1/me/viewings?listing=${home.id}`, { as: winner }).expect(200);
  expect(mine.body.items).toEqual([
    expect.objectContaining({ role: 'BUYER', note: 'Kapının önünde', startsAt: times[0] }),
  ]);
  const sellers = await call('get', '/v1/me/viewings', { as: seller }).expect(200);
  expect(sellers.body.items).toEqual([expect.objectContaining({ role: 'SELLER' })]);

  // Saatler yeniden kaydedilince alınmış randevu durur.
  await call('put', plan, { as: seller, body: { times: [times[2]] } }).expect(204);
  const after = await call('get', plan, { as: seller }).expect(200);
  expect(after.body.slots).toEqual([
    { startsAt: times[0], booked: true },
    { startsAt: times[2], booked: false },
  ]);

  const service = h.app.get(ViewingsService);
  const near = new Date(Date.parse(times[0]!) - 20 * HOUR);
  expect(await service.remind('TR', near)).toBe(2);
  expect(await service.remind('TR', near)).toBe(0);

  await call('delete', `/v1/me/viewings/${first!.id}`, { as: winner }).expect(204);
  expect((await open()).body.slots).toHaveLength(2);
  const types = await db().notification.findMany({
    where: { userId: home.sellerId },
    orderBy: { createdAt: 'asc' },
    select: { type: true },
  });
  expect(types.map((row) => row.type)).toEqual([
    'viewingBooked',
    'viewingReminder',
    'viewingCancelled',
  ]);
});
