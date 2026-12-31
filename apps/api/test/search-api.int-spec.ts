import { randomUUID } from 'node:crypto';
import type { Client } from '@elastic/elasticsearch';
import request from 'supertest';
import { PiiCrypto } from '../src/crypto/pii-crypto.service.js';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { PlacesService, placeId } from '../src/places/places.service.js';
import { SavedSearchDigestService } from '../src/saved-searches/saved-search-digest.service.js';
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
const SALE = stableId('category:realEstate.housing.sale');
const ISTANBUL = placeId('TR', '34');
const KADIKOY = placeId('TR', '34-kadikoy');
const RIZE = placeId('TR', '53');
const WOMEN = stableId('category:fashion.women.tops.tshirts');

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
  publishedAt?: Date;
  delivery?: ('PICKUP' | 'SHIPPING')[];
  shippingPayer?: 'BUYER' | 'SELLER';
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
    // Tablo görünümü (giydirme b1): sütunlar şemadan, kart özeti etiketli.
    expect(body.columns[0]).toEqual({ key: 'brand', name: 'Marka', unit: null, better: null });
    expect(body.columns.find((c: { key: string }) => c.key === 'km')).toMatchObject({
      unit: 'km',
      better: 'lower',
    });
    expect(body.items[0].summary).toEqual({ brand: 'Renault', km: 180_000 });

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

  it('dağılım: kendi süzgeci hariç aralıklar, toplam aynı aramanınki (giydirme b3)', async () => {
    const c = await cars();
    await sync();
    const query = { category: CARS, 'a.brand': 'renault', 'a.km.max': 100_000 };
    const body = await get('/v1/search/distribution', { ...query, attribute: 'km' });
    // km süzgeci sayılmaz (180.000 de görünür), marka sayılır (BMW yok).
    expect(body).toMatchObject({
      total: { value: 1, exact: true },
      min: 40_000,
      max: 180_000,
      missing: 0,
    });
    expect(await ids(query)).toEqual([c.clioNew]);
    const counts = (body.buckets as { count: number }[]).map((b) => b.count);
    expect(counts.reduce((a, b) => a + b, 0)).toBe(2);
    expect(body.buckets.length).toBeLessThanOrEqual(24);
    expect(body.buckets[0]).toEqual({ from: 40_000, to: expect.any(Number), count: 1 });
    expect(body.buckets.at(-1)).toMatchObject({ count: 1 });

    const price = await get('/v1/search/distribution', { category: CARS, attribute: 'price' });
    expect(price).toMatchObject({ total: { value: 3 }, min: 40_000_000 });
    // Hiç ilan yoksa aralık da yok.
    const none = { category: CARS, 'a.brand': 'fiat', attribute: 'km' };
    expect(await get('/v1/search/distribution', none)).toEqual({
      total: { value: 0, exact: true },
      min: null,
      max: null,
      missing: 0,
      buckets: [],
    });
    // Alanı boş ilanlar sayılır: süzgeç açılınca görünmeyecekler.
    const power = await get('/v1/search/distribution', { category: CARS, attribute: 'powerHp' });
    expect(power).toMatchObject({ total: { value: 3 }, min: null, missing: 3, buckets: [] });
    await get('/v1/search/distribution', { category: CARS, attribute: 'brand' }, 400);
    await get('/v1/search/distribution', { category: CARS }, 400);
  });

  it('fiyat göstergesi: benzer yayındaki ilanların ortancasıyla karşılaştırır (rakip 1)', async () => {
    const clio = (priceMinor: number, extra: { sellerId?: string; year?: number } = {}) =>
      listing({
        categoryId: CARS,
        title: 'Renault Clio',
        attributes: { brand: 'renault', series: 'clio', year: extra.year ?? 2020, km: 80_000 },
        priceMinor: BigInt(priceMinor),
        ...(extra.sellerId ? { sellerId: extra.sellerId } : {}),
      });
    const own = await clio(80_000_000);
    const other = await seller();
    for (const price of [90_000_000, 100_000_000, 110_000_000]) {
      await clio(price, { sellerId: other });
    }
    await sync();
    const path = `/v1/search/price-insight/${own}`;
    // Üç benzer ilan yetmez; aynı satıcının dördüncüsü ve eski model sayılmaz.
    expect(await get(path)).toEqual({ insight: null });
    await clio(500_000_000, { sellerId: other });
    await clio(10_000_000, { year: 2005 });
    await sync();
    expect(await get(path)).toEqual({ insight: null });

    const third = await seller();
    await clio(95_000_000, { sellerId: third });
    await clio(105_000_000, { sellerId: third });
    await sync();
    const { insight } = await get(path);
    expect(insight).toMatchObject({ basis: 'TOTAL', scope: 'series', count: 5, place: null });
    expect(insight.differenceBasisPoints).toBeLessThan(-1_500);
    expect(insight.verdict).toBe('great');
    // Yayında olmayan ilan ve bozuk kimlik.
    expect(await get(`/v1/search/price-insight/${randomUUID()}`)).toEqual({ insight: null });
    expect(await get('/v1/search/price-insight/yok')).toEqual({ insight: null });
  });

  it('harita: ilçe başına sayı ve en düşük fiyat; toplam aynı aramanınki (giydirme b4)', async () => {
    const province = (
      await h.databases.db('TR').place.findUniqueOrThrow({ where: { id: KADIKOY } })
    ).parentId!;
    const flat = (placeId: string, priceMinor: number, rooms = '2-1') =>
      listing({
        categoryId: RENT,
        title: 'Kiralık daire',
        attributes: { rooms, area: 90 },
        placeId,
        priceMinor: BigInt(priceMinor),
      });
    const first = await flat(KADIKOY, 3_000_000);
    await flat(KADIKOY, 2_500_000);
    await flat(KADIKOY, 9_000_000, '3-1');
    // Yalnızca ili yazılmış ilan haritada yer almaz ama toplamda sayılır.
    await flat(province, 1_000_000);
    await sync();

    const query = { category: RENT, 'a.rooms': '2-1' };
    const body = await get('/v1/search/map', query);
    expect(body).toEqual({
      total: 3,
      unplaced: 1,
      places: [
        {
          id: KADIKOY,
          name: 'Kadıköy',
          province: 'İstanbul',
          lat: expect.any(Number),
          lng: expect.any(Number),
          count: 2,
          minPrice: { amountMinor: 2_500_000, currency: 'TRY' },
        },
      ],
    });
    expect((await search(query)).total.value).toBe(3);
    expect(JSON.stringify(body)).not.toContain(first);
    expect((await get('/v1/search/map', { ...query, priceMin: 2_600_000 })).places[0].count).toBe(
      1,
    );
    await get('/v1/search/map', { category: RENT, page: 'x' }, 400);

    // Çizilen alan (ADR-0142): merkezi içeride kalan ilçe; başka yerde çizilen alanda ilan yok.
    const { lat, lng } = body.places[0];
    const square = (north: number, east: number) =>
      [
        [north - 0.02, east - 0.02],
        [north + 0.02, east - 0.02],
        [north + 0.02, east + 0.02],
        [north - 0.02, east + 0.02],
      ]
        .map((point) => point.map((value) => value.toFixed(3)).join('_'))
        .join('_');
    const here = { ...query, drawn: square(lat, lng) };
    expect((await search(here)).total.value).toBe(2);
    expect((await get('/v1/search/map', here)).area).toEqual([KADIKOY]);
    expect((await search({ ...query, drawn: square(39.9, 32.85) })).total.value).toBe(0);
    await get('/v1/search', { drawn: '41_29' }, 400);
  });

  it('metrekare fiyatı yalnızca satılık emlakta (giydirme b4)', async () => {
    const home = (categoryId: string, title: string) =>
      listing({
        categoryId,
        title,
        attributes: { rooms: '2-1', area: 100, propertyType: 'villa' },
        placeId: KADIKOY,
        priceMinor: 500_000_000n,
      });
    await home(SALE, 'Satılık villa');
    await home(RENT, 'Kiralık villa');
    await sync();
    const [sale] = (await search({ category: SALE })).items;
    expect(sale).toMatchObject({
      unitPrice: { amountMinor: 5_000_000, currency: 'TRY' },
      summary: { propertyType: 'Villa', area: 100, rooms: '2+1' },
    });
    expect((await search({ category: RENT })).items[0]).not.toHaveProperty('unitPrice');
  });

  it('ürün kartı (giydirme c): marka, durum ve beden etiketli; kargo bedava; favori sayısı', async () => {
    const dress = await listing({
      categoryId: WOMEN,
      title: 'Mango elbise',
      attributes: { brand: 'Mango', condition: 'barely-used', size: 'm' },
      delivery: ['SHIPPING'],
      shippingPayer: 'SELLER',
    });
    const plain = await listing({ categoryId: WOMEN, title: 'Markasız elbise', attributes: {} });
    await sync();
    // Kategorisiz arama da (dünya sayfası) kart bilgilerini taşır.
    for (const query of [{ q: 'elbise' }, { category: WOMEN }] as Query[]) {
      const body = await search(query);
      const card = (id: string) => body.items.find((i: { id: string }) => i.id === id);
      expect(card(dress)).toMatchObject({
        facts: { brand: 'Mango', condition: 'Az kullanılmış', size: 'M' },
        freeShipping: true,
        favoriteCount: 0,
      });
      expect(card(plain)).toMatchObject({ facts: {}, freeShipping: false });
    }
    // Ürün kartı alanı olmayan kökte `facts` yok.
    const car = await listing({ categoryId: CARS, title: 'Clio elbise', attributes: {} });
    await sync();
    const body = await search({ q: 'Clio elbise' });
    expect(body.items.find((i: { id: string }) => i.id === car)).not.toHaveProperty('facts');
  });

  it('metin araması tek kategoride toplanınca o kategoriyi söyler (göze çarpanlar 3)', async () => {
    await cars();
    await sync();
    expect((await search({ q: 'clio' })).facets.focus).toMatchObject({ id: CARS });
    expect((await search({ q: 'clio', category: CARS })).facets).not.toHaveProperty('focus');
    expect((await search({ q: 'bulunmayanurun' })).facets).not.toHaveProperty('focus');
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

    // Metinli sorguda puan sırası da imleçle ilerler. Yenilik puanının zaman çapası imleçte:
    // istekler arasında saat ilerlese de sayfa sınırındaki ilan tekrar gelmez.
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
      path: ['vasita', 'otomobil'],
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

describe('site haritası (Faz 3d)', () => {
  it('kategoriler dillere göre kökten yol; gizli kategori yok', async () => {
    const body = (await get('/v1/sitemap/categories')) as { id: string; paths: object }[];
    expect(body.find((c) => c.id === CARS)?.paths).toEqual({
      tr: ['vasita', 'otomobil'],
      bg: ['prevozni-sredstva', 'avtomobili'],
      en: ['vehicles', 'cars'],
    });
    expect(body.find((c) => c.id === VEHICLES)).toBeDefined();
  });

  it('ilanlar marketin saat dilimindeki yayın gününe göre; gün dosyası', async () => {
    // 20:30 UTC İstanbul'da 23:30 (aynı gün), 21:30 UTC ertesi gün 00:30.
    const late = await listing({
      categoryId: CARS,
      title: 'Gece ilanı',
      publishedAt: new Date(Date.UTC(2026, 10, 30, 20, 30)),
    });
    const early = await listing({
      categoryId: CARS,
      title: 'Sabah İlanı',
      publishedAt: new Date(Date.UTC(2026, 10, 30, 21, 30)),
    });
    await sync();
    const days = (await get('/v1/sitemap/listings')) as { day: string; count: number }[];
    expect(days.map(({ day, count }) => ({ day, count }))).toEqual([
      { day: '2026-11-30', count: 1 },
      { day: '2026-12-01', count: 1 },
    ]);
    expect(await get('/v1/sitemap/listings/2026-11-30/1')).toEqual([
      { id: late, slug: 'gece-ilani', updatedAt: expect.any(String) },
    ]);
    const next = (await get('/v1/sitemap/listings/2026-12-01/1')) as { id: string; slug: string }[];
    expect(next.map((l) => [l.id, l.slug])).toEqual([[early, 'sabah-ilani']]);
    expect(await get('/v1/sitemap/listings/2026-12-01/2')).toEqual([]);
    await get('/v1/sitemap/listings/2026-12-1/1', {}, 404);
    await get('/v1/sitemap/listings/2026-12-01/x', {}, 400);
  });
});

describe('kayıtlı arama özeti (Faz 3d)', () => {
  it('son özetten sonra yayınlanan eşleşen ilanlar e-postada; ikinci tarama boş', async () => {
    const user = await db().user.create({
      data: {
        market: 'TR',
        locale: 'tr',
        emailHash: `hash-${randomUUID()}`,
        emailEnc: h.app.get(PiiCrypto).encrypt('TR', 'ayse@example.com'),
        passwordHash: 'hash',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
      },
    });
    const since = new Date(Date.UTC(2026, 11, 1, 0, 30));
    await db().savedSearch.create({
      data: {
        userId: user.id,
        name: 'Clio',
        categoryId: CARS,
        filters: { q: 'clio' },
        createdAt: since,
      },
    });
    await db().savedSearch.create({
      data: {
        userId: user.id,
        name: 'Sessiz',
        filters: { q: 'clio' },
        notify: false,
        createdAt: since,
      },
    });
    await listing({
      categoryId: CARS,
      title: 'Eski Clio',
      publishedAt: new Date(Date.UTC(2026, 11, 1, 0, 10)),
    });
    await listing({
      categoryId: CARS,
      title: 'Yeni Clio',
      publishedAt: new Date(Date.UTC(2026, 11, 1, 1, 0)),
    });
    await listing({
      categoryId: CARS,
      title: 'Yeni Megane',
      publishedAt: new Date(Date.UTC(2026, 11, 1, 1, 0)),
    });
    await sync();
    const digest = h.app.get(SavedSearchDigestService);
    const now = new Date(Date.UTC(2026, 11, 2, 5));
    expect(await digest.digest('TR', now)).toBe(1);
    await h.deliverNotifications();
    const mail = h.mail.sent.at(-1)!;
    expect(mail.to).toBe('ayse@example.com');
    expect(mail.text).toContain('Clio: 1 yeni ilan');
    expect(mail.text).not.toContain('Sessiz');
    expect(mail.text).toContain(`/tr/arama?q=clio&category=${CARS}`);
    expect(await digest.digest('TR', new Date(Date.UTC(2026, 11, 3, 5)))).toBe(0);
  });
});
