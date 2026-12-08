import { randomUUID } from 'node:crypto';
import type { Client } from '@elastic/elasticsearch';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { PlacesService, placeId } from '../src/places/places.service.js';
import { SearchIndexService } from '../src/search/search-index.service.js';
import { SearchIndexer } from '../src/search/search-indexer.service.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 3b: herkese açık arama API'si (ADR-0020) gerçek Elasticsearch dizini üzerinde. İlanlar
 * doğrudan veritabanına yazılır; tetikleyici ve işçi dizine aktarır (ADR-0019).
 */
const TR = 'tr.localhost';
const VEHICLES = stableId('category:vehicles');
const CARS = stableId('category:vehicles.cars');
const EPIN = stableId('category:digital.epin');
const RENT = stableId('category:realEstate.housing.rent');
const ISTANBUL = placeId('TR', '34');
const KADIKOY = placeId('TR', '34-kadikoy');
const RIZE = placeId('TR', '53');

let h: Harness;
let indexer: SearchIndexer;
let es: Client;
let alias: string;
const db = () => h.databases.db('TR');

beforeAll(async () => {
  h = await createHarness({ LISTING_REVIEW_MODE: 'auto', OCR_ENABLED: 'false' });
  await h.app.get(CatalogSeeder).seed('TR');
  await h.app.get(PlacesService).import('TR');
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

const sync = () => indexer.drain('TR', { refresh: true });

type Query = Record<string, string | number>;
const get = (path: string, query: Query = {}, status = 200) =>
  request(h.app.getHttpServer())
    .get(path)
    .query(query)
    .set('Host', TR)
    .expect(status)
    .then((response) => response.body);
const search = (query: Query = {}, status = 200) => get('/v1/search', query, status);
const ids = async (query: Query) =>
  ((await search(query)).items as { id: string }[]).map((item) => item.id);

let sellerId: string;
let minutes = 0;

async function seller(type: 'INDIVIDUAL' | 'BUSINESS' = 'INDIVIDUAL') {
  const user = await db().user.create({
    data: {
      market: 'TR',
      locale: 'tr',
      emailHash: `hash-${randomUUID()}`,
      emailEnc: 'enc',
      passwordHash: 'hash',
      status: 'ACTIVE',
      type,
    },
  });
  return user.id;
}

/** Her ilan bir öncekinden bir dakika yeni: "en yeni" sırası kararlı. */
async function listing(data: {
  categoryId: string;
  title: string;
  attributes?: Record<string, string | number | boolean>;
  placeId?: string;
  priceMinor?: bigint;
  safePayment?: boolean;
  sellerId?: string;
}) {
  minutes += 1;
  const created = await db().listing.create({
    data: {
      sellerId,
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      currency: 'TRY',
      status: 'ACTIVE',
      publishedAt: new Date(Date.UTC(2026, 11, 1, 0, minutes)),
      attributes: {},
      ...data,
    },
  });
  return created.id;
}

beforeEach(async () => {
  sellerId = await seller();
});

describe('metin araması ve sorgu yorumu', () => {
  it('"İstanbul Kadıköy 2+1 kiralık": yer süzgeci ve kalan metin', async () => {
    const rent = await listing({
      categoryId: RENT,
      title: 'Metroya yakın bakımlı daire',
      attributes: { rooms: '2-1' },
      placeId: KADIKOY,
    });
    await listing({
      categoryId: RENT,
      title: 'Deniz manzaralı daire',
      attributes: { rooms: '2-1' },
      placeId: RIZE,
    });
    await listing({
      categoryId: RENT,
      title: 'Geniş aile dairesi',
      attributes: { rooms: '3-1' },
      placeId: KADIKOY,
    });
    await sync();

    const body = await search({ q: 'İstanbul Kadıköy 2+1 kiralık' });
    expect(body.items.map((i: { id: string }) => i.id)).toEqual([rent]);
    expect(body.interpreted).toEqual({
      placeId: KADIKOY,
      text: '2+1 kiralık',
      place: ['Kadıköy', 'İstanbul'],
    });
    expect(body.items[0]).toMatchObject({
      title: 'Metroya yakın bakımlı daire',
      slug: 'metroya-yakin-bakimli-daire',
      place: ['Kadıköy', 'İstanbul'],
      status: 'ACTIVE',
    });
    // Yorum kapatılınca yer adı metin olarak aranır: aynı ilan.
    const literal = await search({ q: 'istanbul kadikoy 2+1 kiralik', interpret: 'false' });
    expect(literal.interpreted).toBeNull();
    expect(literal.items.map((i: { id: string }) => i.id)).toEqual([rent]);
    // Yalnızca il: ilin bütün ilanları, metin araması yok.
    expect((await search({ q: 'istanbul' })).total).toEqual({ value: 2, exact: true });
  });

  it('Kiril ↔ Latin, yazım hatası ve kök bulma', async () => {
    const phone = await listing({ categoryId: EPIN, title: 'Samsung telefon kılıfı' });
    const car = await listing({
      categoryId: CARS,
      title: 'Temiz Renault Clio',
      attributes: { brand: 'renault', km: 50_000 },
    });
    await sync();
    expect(await ids({ q: 'телефон' })).toEqual([phone]);
    expect(await ids({ q: 'TELEFON' })).toEqual([phone]);
    expect(await ids({ q: 'renalt' })).toEqual([car]);
    expect(await ids({ q: 'clıo otomobil' })).toEqual([car]);
    expect(await ids({ q: 'kılıflar' })).toEqual([phone]);
    expect(await ids({ q: 'tamamen alakasız' })).toEqual([]);
  });
});

describe('süzgeçler ve sayımlar', () => {
  async function cars() {
    const business = await seller('BUSINESS');
    return {
      clioNew: await listing({
        categoryId: CARS,
        title: 'Renault Clio 2020',
        attributes: { brand: 'renault', km: 40_000, damageRecord: false },
        priceMinor: 90_000_000n,
        placeId: KADIKOY,
        safePayment: true,
      }),
      clioOld: await listing({
        categoryId: CARS,
        title: 'Renault Clio 2012',
        attributes: { brand: 'renault', km: 180_000, damageRecord: true },
        priceMinor: 40_000_000n,
        placeId: RIZE,
      }),
      bmw: await listing({
        categoryId: CARS,
        title: 'BMW 320i',
        attributes: { brand: 'bmw', km: 90_000, damageRecord: false },
        priceMinor: 150_000_000n,
        placeId: ISTANBUL,
        sellerId: business,
      }),
      epin: await listing({ categoryId: EPIN, title: 'Oyun kodu', priceMinor: 10_000n }),
    };
  }

  it('kategori alanları: seçili değerin sayısı diğer değerleri gizlemez', async () => {
    const c = await cars();
    await sync();
    const body = await search({ category: CARS, 'a.brand': 'renault', sort: 'priceAsc' });
    expect(body.items.map((i: { id: string }) => i.id)).toEqual([c.clioOld, c.clioNew]);
    const facet = (key: string) =>
      body.facets.attributes.find((a: { key: string }) => a.key === key);
    expect(facet('brand').buckets).toEqual([
      { value: 'renault', label: 'Renault', count: 2 },
      { value: 'bmw', label: 'BMW', count: 1 },
    ]);
    expect(facet('km')).toMatchObject({ unit: 'km', min: 40_000, max: 180_000 });
    expect(facet('damageRecord').buckets).toEqual([
      { value: 'false', label: null, count: 1 },
      { value: 'true', label: null, count: 1 },
    ]);
    expect(body.facets.price).toEqual({ min: 40_000_000, max: 90_000_000 });

    expect(await ids({ category: CARS, 'a.km.max': 100_000, sort: 'priceAsc' })).toEqual([
      c.clioNew,
      c.bmw,
    ]);
    expect(await ids({ category: CARS, 'a.damageRecord': 'true' })).toEqual([c.clioOld]);
    expect(await ids({ category: CARS, sort: 'attr:km:desc' })).toEqual([
      c.clioOld,
      c.bmw,
      c.clioNew,
    ]);
  });

  it('üst kategori, alt kategori sayımı, fiyat, yer, anahtarlar', async () => {
    const c = await cars();
    await sync();
    const root = await search({ category: VEHICLES });
    expect(root.total.value).toBe(3);
    expect(root.facets.categories).toEqual([
      expect.objectContaining({ id: CARS, slug: 'otomobil', count: 3 }),
    ]);
    const all = await search();
    expect(all.facets.categories.map((x: { id: string }) => x.id)).toEqual(
      expect.arrayContaining([VEHICLES, stableId('category:digital')]),
    );
    expect(await ids({ priceMin: 50_000_000, priceMax: 100_000_000 })).toEqual([c.clioNew]);
    expect(await ids({ place: ISTANBUL, sort: 'priceAsc' })).toEqual([c.clioNew, c.bmw]);
    expect(await ids({ safePay: 'true' })).toEqual([c.clioNew]);
    expect(await ids({ business: 'true' })).toEqual([c.bmw]);
    expect(await ids({ business: 'false', category: CARS })).toEqual([c.clioOld, c.clioNew]);
  });

  it('konum: yarıçap ve yakınlık sırası', async () => {
    const c = await cars();
    await sync();
    // Kadıköy merkezinden 30 km: İstanbul ilanları; Rize dışarıda.
    expect(await ids({ near: '40.9869,29.0367', radiusKm: 30, sort: 'nearest' })).toEqual([
      c.clioNew,
      c.bmw,
    ]);
    // Rize merkezine göre sıra: Kadıköy, İstanbul merkezinden daha yakın.
    expect(await ids({ near: '40.9317,40.8478', sort: 'nearest', category: CARS })).toEqual([
      c.clioOld,
      c.clioNew,
      c.bmw,
    ]);
    // Yer seçimi hem süzgeç hem merkezdir.
    expect(await ids({ place: RIZE, sort: 'nearest' })).toEqual([c.clioOld]);
  });
});

describe('sayfalama', () => {
  it('sayfa numarası ve imleç aynı sırayı verir', async () => {
    const created: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      created.push(await listing({ categoryId: EPIN, title: `Kod ${i}` }));
    }
    await sync();
    const newest = created.toReversed();
    expect(await ids({ size: 2, page: 2 })).toEqual(newest.slice(2, 4));

    const seen: string[] = [];
    let cursor: string | null = null;
    do {
      const body = await search({ size: 2, ...(cursor ? { cursor } : {}) });
      seen.push(...body.items.map((i: { id: string }) => i.id));
      cursor = body.nextCursor;
    } while (cursor);
    expect(seen).toEqual(newest);

    // Metinli sorguda puan sırası da imleçle ilerler.
    const first = await search({ q: 'kod', size: 3 });
    const second = await search({ q: 'kod', size: 3, cursor: first.nextCursor });
    expect([...first.items, ...second.items].map((i: { id: string }) => i.id).sort()).toEqual(
      [...created].sort(),
    );
    expect(second.nextCursor).toBeNull();
  });
});

describe('öneriler ve hatalar', () => {
  it('kategori adı ve ilan başlığı önerisi', async () => {
    await listing({
      categoryId: CARS,
      title: 'Renault Clio temiz',
      attributes: { brand: 'renault' },
    });
    await listing({ categoryId: CARS, title: 'Renault Megane', attributes: { brand: 'renault' } });
    await sync();
    const body = await get('/v1/search/suggest', { q: 'otom' });
    expect(body.categories).toContainEqual({
      id: CARS,
      name: 'Otomobil',
      slug: 'otomobil',
      parents: ['Vasıta'],
    });
    const titles = await get('/v1/search/suggest', { q: 'renault cl' });
    expect(titles.queries).toEqual(['Renault Clio temiz']);
  });

  it('geçersiz parametre 400, bilinmeyen yer ve kategori 404', async () => {
    const bad = await search({ foo: 'x', sort: 'nearest' }, 400);
    expect(bad.fields).toEqual(
      expect.arrayContaining([
        { field: 'foo', code: 'unknownParameter' },
        { field: 'sort', code: 'locationRequired' },
      ]),
    );
    await search({ place: randomUUID() }, 404);
    await search({ category: randomUUID() }, 404);
    await search({ cursor: 'bozuk' }, 400);
  });
});
