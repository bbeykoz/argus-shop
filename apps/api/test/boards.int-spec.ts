import { randomUUID } from 'node:crypto';
import { decodeId } from '@argus/types';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/** Birlikte seçelim ve afişin kısa adresi (ADR-0143) gerçek veritabanında. */
const TR = 'tr.localhost';
const CARS = stableId('category:vehicles.cars');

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

async function car(title: string, status: 'ACTIVE' | 'PASSIVE' = 'ACTIVE') {
  const { id: sellerId } = await db().user.create({
    data: {
      market: 'TR',
      locale: 'tr',
      emailHash: `hash-${randomUUID()}`,
      emailEnc: 'enc',
      passwordHash: 'hash',
      status: 'ACTIVE',
    },
  });
  return db().listing.create({
    data: {
      sellerId,
      categoryId: CARS,
      title,
      description: 'Oylama denemesi ilanı',
      originalLocale: 'tr',
      currency: 'TRY',
      status,
      publishedAt: new Date(),
      priceMinor: 92_500_000n,
      attributes: { brand: 'renault', series: 'clio', year: 2019, km: 84_500 },
    },
  });
}

it('oylama: açma, misafir oyu, bildirim, silme', async () => {
  const [first, second, hidden] = [
    await car('Beyaz Clio'),
    await car('Gri Clio'),
    await car('Kapalı ilan', 'PASSIVE'),
  ];
  const owner = await withPhone(h, TR, 'kararsiz@example.com', '+905321234561');
  await call('post', '/v1/me/boards', { body: { listingIds: [first.id, second.id] } }).expect(401);
  await call('post', '/v1/me/boards', {
    as: owner,
    body: { listingIds: [first.id, hidden.id] },
  }).expect(404);
  const { token } = (
    await call('post', '/v1/me/boards', {
      as: owner,
      body: { title: 'Yeni araba', listingIds: [second.id, first.id] },
    }).expect(201)
  ).body;

  const votes = `/v1/boards/${token}/votes`;
  await call('put', votes, { body: { listingId: first.id, choice: 'LOVE' } }).expect(400);
  const { voter } = (
    await call('put', votes, {
      body: { listingId: first.id, choice: 'LOVE', name: 'Elif' },
    }).expect(200)
  ).body;
  await call('put', votes, { body: { listingId: second.id, choice: 'NO', voter } }).expect(200);
  await call('put', votes, { body: { listingId: hidden.id, choice: 'NO', voter } }).expect(404);

  const view = (await call('get', `/v1/boards/${token}`).expect(200)).body;
  expect(view).toMatchObject({ title: 'Yeni araba', leader: first.id });
  expect(view.items.map((item: { id: string }) => item.id)).toEqual([second.id, first.id]);
  expect(view.voters).toHaveLength(1);
  expect(view.voters[0]).toMatchObject({ name: 'Elif' });
  expect(JSON.stringify(view)).not.toContain(voter.secret);

  const notices = await db().notification.findMany({
    where: { userId: decodeId(owner.user.id)!.uuid, type: 'boardVote' },
  });
  expect(notices).toHaveLength(1);

  expect((await call('get', '/v1/me/boards', { as: owner }).expect(200)).body.items).toEqual([
    expect.objectContaining({ token, items: 2, voters: 1 }),
  ]);
  await call('delete', `/v1/me/boards/${token}`, { as: owner }).expect(204);
  await call('get', `/v1/boards/${token}`).expect(404);
  expect(await db().choiceBoardVote.count()).toBe(0);
}, 60_000);

it('afişin kısa adresi okutmayı sayar, ilanın değişiklik tarihine dokunmaz', async () => {
  const listing = await car('Camdaki Clio');
  const scan = () => call('post', `/v1/listing-numbers/${listing.number}/scan`);
  expect((await scan().expect(200)).body).toEqual({ id: listing.id, slug: 'camdaki-clio' });
  await scan().expect(200);
  const after = await db().listing.findUniqueOrThrow({ where: { id: listing.id } });
  expect(after.posterScans).toBe(2);
  expect(after.updatedAt).toEqual(listing.updatedAt);
  await db().listing.update({ where: { id: listing.id }, data: { status: 'PASSIVE' } });
  await scan().expect(404);
  await call('post', '/v1/listing-numbers/abc/scan').expect(404);
});
