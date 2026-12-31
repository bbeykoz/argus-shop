import { randomUUID } from 'node:crypto';
import { decodeId } from '@argus/types';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { GarageService } from '../src/garage/garage.service.js';
import { placeId, PlacesService } from '../src/places/places.service.js';
import { SearchIndexService } from '../src/search/search-index.service.js';
import { SearchIndexer } from '../src/search/search-indexer.service.js';
import { withPhone, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/** Garajım ve Evim (ADR-0141): değer gerçek dizinden, hatırlatma bir kez, ilan taslağı dolu. */
const TR = 'tr.localhost';
const HOME = stableId('category:realEstate.housing.sale');
const KADIKOY = placeId('TR', '34-kadikoy');
const DAY = 86_400_000;

let h: Harness;
const db = () => h.databases.db('TR');

beforeAll(async () => {
  h = await createHarness({ LISTING_REVIEW_MODE: 'auto', OCR_ENABLED: 'false' });
  await db().$executeRawUnsafe('TRUNCATE "Place" CASCADE');
  await h.app.get(CatalogSeeder).seed('TR');
  await h.app.get(PlacesService).import('TR');
  await h.reset();
  await h.app.get(SearchIndexer).reindex('TR');
}, 120_000);
afterAll(async () => {
  const index = h.app.get(SearchIndexService);
  const indices = Object.keys(await index.client.indices.get({ index: `${index.alias('TR')}-*` }));
  if (indices.length > 0) await index.client.indices.delete({ index: indices });
  await h.reset();
  await db().$executeRawUnsafe('TRUNCATE "Place", "Listing" CASCADE');
  await h.close();
});

const call = (
  as: Session,
  method: 'get' | 'post' | 'put' | 'delete',
  path: string,
  body?: object,
) =>
  request(h.app.getHttpServer())
    [method](path)
    .set({ Authorization: `Bearer ${as.accessToken}`, Host: TR })
    .send(body);
const dayFrom = (days: number) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(
    new Date(Date.now() + days * DAY),
  );

/** Kadıköy'de beş ayrı satıcının 100 m² evi. */
async function homes(lira: readonly number[]) {
  for (const price of lira) {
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
    await db().listing.create({
      data: {
        sellerId,
        categoryId: HOME,
        placeId: KADIKOY,
        title: 'Konut',
        description: 'Garaj denemesi ilanı',
        originalLocale: 'tr',
        currency: 'TRY',
        status: 'ACTIVE',
        publishedAt: new Date(),
        priceMinor: BigInt(price) * 100n,
        attributes: { area: 100, rooms: '3-1' },
      },
    });
  }
  await h.app.get(SearchIndexer).drain('TR', { refresh: true });
}

it('ev eklenir, değeri çıkar, hatırlatma bir kez gider, ilana çevrilir, silinir', async () => {
  await homes([8_000_000, 9_000_000, 10_000_000, 11_000_000, 12_000_000]);
  const owner = await withPhone(h, TR, 'sahip@example.com', '+905321234567');
  const other = await withPhone(h, TR, 'baska@example.com', '+905321234568');

  await call(owner, 'post', '/v1/me/garage', {
    categoryId: HOME,
    attributes: { rooms: '3-1' },
    placeId: KADIKOY,
  }).expect(400);
  const body = {
    categoryId: HOME,
    name: 'Yazlık',
    attributes: { rooms: '3-1', area: 120 },
    placeId: KADIKOY,
    dates: { earthquake: dayFrom(7) },
  };
  const { id } = (await call(owner, 'post', '/v1/me/garage', body).expect(201)).body;

  const [item] = (await call(owner, 'get', '/v1/me/garage').expect(200)).body.items;
  expect(item).toMatchObject({
    id,
    kind: 'HOME',
    name: 'Yazlık',
    title: '3+1 konut, 120 m²',
    estimate: {
      value: { amountMinor: 1_200_000_000, currency: 'TRY' },
      count: 5,
      scope: 'district',
    },
    nextYear: null,
    dates: [
      { kind: 'earthquake', dueOn: dayFrom(7), daysLeft: 7 },
      { kind: 'homeInsurance', dueOn: null },
    ],
    listing: null,
  });
  expect(item.place.map((place: { name: string }) => place.name)).toEqual(['İstanbul', 'Kadıköy']);
  expect(await db().garageValue.count({ where: { itemId: id } })).toBe(1);

  const garage = h.app.get(GarageService);
  expect(await garage.snapshot('TR')).toBe(1);
  expect(await db().garageValue.count()).toBe(1);
  expect(await garage.remind('TR')).toBe(1);
  expect(await garage.remind('TR')).toBe(0);
  const notices = await db().notification.findMany({
    where: { userId: decodeId(owner.user.id)!.uuid, type: 'garageReminder' },
  });
  expect(notices).toHaveLength(1);
  expect(notices[0]!.data).toEqual({ item: 'Yazlık', reminder: 'earthquake', days: 7 });

  // Başkası göremez, değiştiremez.
  expect((await call(other, 'get', '/v1/me/garage').expect(200)).body.items).toEqual([]);
  await call(other, 'put', `/v1/me/garage/${id}`, body).expect(404);
  await call(other, 'post', `/v1/me/garage/${id}/listing`).expect(404);

  const draft = (await call(owner, 'post', `/v1/me/garage/${id}/listing`).expect(201)).body;
  expect(await db().listing.findUniqueOrThrow({ where: { id: draft.id } })).toMatchObject({
    status: 'DRAFT',
    title: '3+1 konut, 120 m²',
    placeId: KADIKOY,
    priceMinor: 1_200_000_000n,
    attributes: { rooms: '3-1', area: 120 },
  });
  // Açık ilanı varken yenisi açılmaz.
  const again = await call(owner, 'post', `/v1/me/garage/${id}/listing`).expect(201);
  expect(again.body.id).toBe(draft.id);

  await call(other, 'delete', `/v1/me/garage/${id}`).expect(404);
  await call(owner, 'delete', `/v1/me/garage/${id}`).expect(204);
  expect(await db().garageDate.count()).toBe(0);
}, 60_000);
