import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { placeId, PlacesService } from '../src/places/places.service.js';
import { PropertyIndexService } from '../src/property-index/property-index.service.js';
import { SearchIndexService } from '../src/search/search-index.service.js';
import { SearchIndexer } from '../src/search/search-indexer.service.js';
import { createHarness, type Harness } from './int/harness.js';

/** Emlak endeksi (ADR-0132): fiyatlar gerçek dizinden, geçmiş haftalık kayıttan. */
const TR = 'tr.localhost';
const SALE = stableId('category:realEstate.housing.sale');
const RENT = stableId('category:realEstate.housing.rent');
const KADIKOY = placeId('TR', '34-kadikoy');
const RIZE = placeId('TR', '53');

let h: Harness;
const db = () => h.databases.db('TR');

beforeAll(async () => {
  h = await createHarness({ LISTING_REVIEW_MODE: 'auto', OCR_ENABLED: 'false' });
  // Öbür dosyaların eklediği örnek ilçe il sayısını bozmasın.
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

const get = (path: string, status = 200) =>
  request(h.app.getHttpServer())
    .get(path)
    .set('Host', TR)
    .expect(status)
    .then((response) => response.body);

async function sellers(count: number) {
  const ids: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const { id } = await db().user.create({
      data: {
        market: 'TR',
        locale: 'tr',
        emailHash: `hash-${randomUUID()}`,
        emailEnc: 'enc',
        passwordHash: 'hash',
        status: 'ACTIVE',
      },
    });
    ids.push(id);
  }
  return ids;
}

/** 100 m² konutlar, satıcılara sırayla. */
const homes = (
  categoryId: string,
  place: string,
  lira: readonly number[],
  owners: readonly string[],
) =>
  db().listing.createMany({
    data: lira.map((price, i) => ({
      sellerId: owners[i % owners.length]!,
      categoryId,
      placeId: place,
      title: 'Konut',
      description: 'Endeks denemesi ilanı',
      originalLocale: 'tr',
      currency: 'TRY',
      status: 'ACTIVE' as const,
      publishedAt: new Date(),
      priceMinor: BigInt(price) * 100n,
      attributes: { area: 100 },
    })),
  });

it('ilçe, il ve ülkenin ortancası; az ilanlı ve tek satıcılı yer yok; haftanın kaydı', async () => {
  const owners = await sellers(4);
  await homes(SALE, KADIKOY, [6_000_000, 8_000_000, 9_000_000, 10_000_000, 20_000_000], owners);
  await homes(RENT, KADIKOY, [30_000, 35_000, 37_500, 40_000, 45_000], owners);
  // Rize'de beş ilan vardır ama hepsi tek satıcının.
  await homes(SALE, RIZE, [1_000_000, 1_000_000, 1_000_000, 1_000_000, 1_000_000], [owners[0]!]);
  await h.app.get(SearchIndexer).drain('TR', { refresh: true });

  const district = await get('/v1/property-index?city=istanbul&district=kadikoy');
  expect(district).toMatchObject({
    sale: { median: { amountMinor: 9_000_000, currency: 'TRY' }, count: 5 },
    rent: { median: { amountMinor: 37_500, currency: 'TRY' }, count: 5 },
    years: 20,
    categories: { sale: SALE, rent: RENT },
  });
  const country = await get('/v1/property-index');
  expect(country.areas).toHaveLength(81);
  expect(
    (country.areas as { slug: string; sale: unknown }[]).filter((a) => a.sale).map((a) => a.slug),
  ).toEqual(['istanbul']);
  expect(country.sale.count).toBe(10);
  const city = await get('/v1/property-index?city=istanbul');
  expect(city.areas).toHaveLength(39);

  await get('/v1/property-index?city=yok', 404);
  await get('/v1/property-index?district=kadikoy', 400);

  // Aynı hafta iki kez çalışır: kayıt çoğalmaz. Satılık ve kiralıkta ülke, İstanbul, Kadıköy.
  const service = h.app.get(PropertyIndexService);
  expect(await service.snapshot('TR')).toBe(6);
  expect(await service.snapshot('TR')).toBe(6);
  expect(await db().propertyIndexPoint.count()).toBe(6);
  expect((await get('/v1/property-index')).history).toEqual([
    { week: expect.any(String), sale: expect.any(Number), rent: 37_500 },
  ]);
  expect(await get('/v1/property-index/places')).toEqual({
    items: [['istanbul'], ['istanbul', 'kadikoy']],
  });
}, 60_000);
