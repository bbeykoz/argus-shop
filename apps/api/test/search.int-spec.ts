import { randomUUID } from 'node:crypto';
import type { Client } from '@elastic/elasticsearch';
import sharp from 'sharp';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { PhotoProcessor } from '../src/listings/photo-processor.service.js';
import { PlacesService, placeId } from '../src/places/places.service.js';
import type { ListingDocument } from '../src/search/search-document.js';
import { SearchIndexService } from '../src/search/search-index.service.js';
import { SearchIndexer } from '../src/search/search-indexer.service.js';
import { withPhone } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Faz 3a: arama dizini senkronu (ADR-0019). Gerçek PostgreSQL tetikleyicileri outbox'a yazar,
 * işçi Elasticsearch'e (ICU eklentili imaj) aktarır. Test dizinleri `argus-test-` önekiyle
 * ayrıdır; her test boş bir dizinle başlar.
 */
const TR = 'tr.localhost';
const VEHICLES = stableId('category:vehicles');
const CARS = stableId('category:vehicles.cars');
const EPIN = stableId('category:digital.epin');
const HOUSING = stableId('category:realEstate.housing');
const RENT = stableId('category:realEstate.housing.rent');
const ISTANBUL = placeId('TR', '34');
const KADIKOY = placeId('TR', '34-kadikoy');

let h: Harness;
let indexer: SearchIndexer;
let es: Client;
let alias: string;
const http = () => request(h.app.getHttpServer());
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
  // Boş yeni dizin; eski test dizini silinir.
  await indexer.reindex('TR');
});

const sync = () => indexer.drain('TR', { refresh: true });

async function document(id: string): Promise<ListingDocument | null> {
  const found = await es.get<ListingDocument>({ index: alias, id }, { ignore: [404] });
  return found.found ? (found._source ?? null) : null;
}

async function search(text: string): Promise<string[]> {
  const result = await es.search<ListingDocument>({
    index: alias,
    query: {
      multi_match: {
        query: text,
        type: 'cross_fields',
        operator: 'and',
        fields: ['title', 'description', 'categoryText', 'attributeText', 'placeText'],
      },
    },
  });
  return result.hits.hits.map((hit) => hit._id!).sort();
}

/** Doğrudan veritabanına satıcı (tetikleyicileri sınamak için HTTP akışı gerekmez). */
async function seller(status: 'ACTIVE' | 'SUSPENDED' = 'ACTIVE') {
  const user = await db().user.create({
    data: {
      market: 'TR',
      locale: 'tr',
      emailHash: `hash-${randomUUID()}`,
      emailEnc: 'enc',
      passwordHash: 'hash',
      status,
    },
  });
  return user.id;
}

async function activeListing(data: {
  sellerId: string;
  categoryId: string;
  title: string;
  attributes?: Record<string, string | number | boolean>;
  placeId?: string;
  priceMinor?: bigint;
}) {
  const listing = await db().listing.create({
    data: {
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      currency: 'TRY',
      status: 'ACTIVE',
      publishedAt: new Date(),
      attributes: {},
      ...data,
    },
  });
  return listing.id;
}

async function addPhoto(auth: Record<string, string>, listingId: string) {
  const body = await sharp({
    create: { width: 1200, height: 900, channels: 3, background: '#8a6' },
  })
    .jpeg()
    .toBuffer();
  const ticket = await http()
    .post(`/v1/me/listings/${listingId}/photos/upload-url`)
    .set('Host', TR)
    .set(auth)
    .send({ contentType: 'image/jpeg', size: body.length })
    .expect(200);
  h.storage.upload(ticket.body.key, body, 'image/jpeg');
  const registered = await http()
    .post(`/v1/me/listings/${listingId}/photos`)
    .set('Host', TR)
    .set(auth)
    .send({ key: ticket.body.key })
    .expect(202);
  await h.app.get(PhotoProcessor).process('TR', registered.body.photo.id);
}

describe('ilan yaşam döngüsü', () => {
  it('yayına çıkan ilan dizine yazılır, değişince güncellenir, yayından kalkınca silinir', async () => {
    const session = await withPhone(h, TR, 'arama-satici@example.com', '+905321234567');
    const auth = { Authorization: `Bearer ${session.accessToken}` };
    const created = await http()
      .post('/v1/me/listings')
      .set('Host', TR)
      .set(auth)
      .send({
        categoryId: CARS,
        title: 'Sahibinden temiz Renault Clio',
        description: 'Bakımları yetkili serviste yapıldı, boyasız, değişensiz. Takas düşünülmez.',
        attributes: {
          brand: 'renault',
          series: 'renault-clio',
          year: 2019,
          km: 64_000,
          fuel: 'diesel',
          gear: 'manual',
          damageRecord: false,
        },
        priceMinor: 85_000_000,
        delivery: ['PICKUP'],
        safePayment: true,
        depositMinor: 1_700_000,
        placeId: KADIKOY,
        neighborhood: 'Moda',
      })
      .expect(201);
    const id = created.body.id as string;
    await addPhoto(auth, id);
    // Taslak dizine yazılmaz.
    await sync();
    expect(await document(id)).toBeNull();

    await http().post(`/v1/me/listings/${id}/publish`).set('Host', TR).set(auth).expect(200);
    await sync();
    const doc = await document(id);
    expect(doc).toMatchObject({
      id,
      title: 'Sahibinden temiz Renault Clio',
      categoryId: CARS,
      categoryPath: [VEHICLES, CARS],
      listingType: 'VEHICLE',
      attrs: {
        k_brand: 'renault',
        k_series: 'renault-clio',
        n_year: 2019,
        n_km: 64_000,
        k_fuel: 'diesel',
        k_gear: 'manual',
        b_damageRecord: false,
      },
      priceMinor: 85_000_000,
      currency: 'TRY',
      delivery: ['PICKUP'],
      safePayment: true,
      placeId: KADIKOY,
      placePath: [ISTANBUL, KADIKOY],
      sellerBusiness: false,
      photoCount: 1,
    });
    expect(doc!.location).toEqual({ lat: expect.any(Number), lon: expect.any(Number) });
    expect(doc!.coverKey).toMatch(/^public\//);
    // Seçenek etiketleri ve kategori adları üç dilde aranabilir.
    expect(doc!.attributeText).toEqual(expect.arrayContaining(['Dizel', 'Дизел', 'Diesel']));
    expect(doc!.categoryText).toEqual(
      expect.arrayContaining(['Vasıta', 'Otomobil', 'Автомобили', 'Cars']),
    );
    expect(doc!.placeText).toEqual(expect.arrayContaining(['İstanbul', 'Kadıköy', 'Moda']));

    await http()
      .patch(`/v1/me/listings/${id}`)
      .set('Host', TR)
      .set(auth)
      .send({ priceMinor: 82_500_000 })
      .expect(200);
    await sync();
    expect((await document(id))!.priceMinor).toBe(82_500_000);

    await http().post(`/v1/me/listings/${id}/deactivate`).set('Host', TR).set(auth).expect(200);
    await sync();
    expect(await document(id)).toBeNull();
  });

  it('yalnızca moderasyon sayacı değişirse outbox yazılmaz', async () => {
    const id = await activeListing({ sellerId: await seller(), categoryId: EPIN, title: 'Kod' });
    await sync();
    await db().listing.update({ where: { id }, data: { openFlags: { increment: 1 } } });
    expect(await db().searchOutbox.count({ where: { processedAt: null } })).toBe(0);
  });
});

describe('popüler sıralaması', () => {
  it('favori eklenip çıkarılınca sayı güncellenir; çok favorili ilan önce gelir', async () => {
    const sellerId = await seller();
    const loved = await activeListing({ sellerId, categoryId: EPIN, title: 'Sevilen kod' });
    const plain = await activeListing({ sellerId, categoryId: EPIN, title: 'Sıradan kod' });
    await sync();
    const fans = [await seller(), await seller()];
    for (const userId of fans) await db().favorite.create({ data: { userId, listingId: loved } });
    await sync();
    expect((await document(loved))?.favoriteCount).toBe(2);
    expect((await document(plain))?.favoriteCount).toBe(0);

    const res = await http().get('/v1/search?sort=popular').set('Host', TR).expect(200);
    expect(res.body.items.map((i: { id: string }) => i.id)).toEqual([loved, plain]);

    await db().favorite.deleteMany({ where: { listingId: loved, userId: fans[0] } });
    await sync();
    expect((await document(loved))?.favoriteCount).toBe(1);
  });
});

describe('arama metni', () => {
  it('ilan numarası tekildir ve aramaya yazılınca ilanı bulur', async () => {
    const sellerId = await seller();
    const ids = await Promise.all(
      ['Numaralı bir', 'Numaralı iki'].map((title) =>
        activeListing({ sellerId, categoryId: CARS, title }),
      ),
    );
    await sync();
    const rows = await db().listing.findMany({
      where: { id: { in: ids } },
      select: { id: true, number: true },
    });
    expect(new Set(rows.map((row) => row.number)).size).toBe(2);
    expect(String(rows[0]!.number)).toMatch(/^\d{8}$/);
    expect(await document(rows[0]!.id)).toMatchObject({ number: String(rows[0]!.number) });
  });

  it('Kiril ↔ Latin, Türkçe karakter ve eş anlamlı aynı ilanı bulur', async () => {
    const sellerId = await seller();
    const phone = await activeListing({
      sellerId,
      categoryId: EPIN,
      title: 'Телефон Samsung Galaxy kutulu',
    });
    const shoes = await activeListing({
      sellerId,
      categoryId: EPIN,
      title: 'Kadın ayakkabı çok şık',
    });
    await sync();
    expect(await search('telefon')).toEqual([phone]);
    expect(await search('телефон')).toEqual([phone]);
    expect(await search('kadin ayakkabi')).toEqual([shoes]);
    expect(await search('KADIN')).toEqual([shoes]);
    expect(await search('akilli telefon')).toEqual([phone]);
  });

  it('"İstanbul Kadıköy 2+1 kiralık": yer, kategori ve seçenek etiketi birlikte', async () => {
    const sellerId = await seller();
    const rent = await activeListing({
      sellerId,
      categoryId: RENT,
      title: 'Metroya yakın bakımlı daire',
      attributes: { rooms: '2-1' },
      placeId: KADIKOY,
    });
    await activeListing({
      sellerId,
      categoryId: RENT,
      title: 'Geniş aile dairesi',
      attributes: { rooms: '3-1' },
      placeId: KADIKOY,
    });
    await sync();
    expect(await search('İstanbul Kadıköy 2+1 kiralık')).toEqual([rent]);
    expect(await search('istanbul kadikoy 2+1 kiralik')).toEqual([rent]);
  });
});

describe('satıcı ve katalog değişiklikleri', () => {
  it('askıya alınan satıcının ilanları kalkar, hesap açılınca geri gelir', async () => {
    const sellerId = await seller();
    const id = await activeListing({ sellerId, categoryId: EPIN, title: 'Valorant kod' });
    await sync();
    expect(await document(id)).not.toBeNull();

    await db().user.update({ where: { id: sellerId }, data: { status: 'SUSPENDED' } });
    await sync();
    expect(await document(id)).toBeNull();

    await db().user.update({
      where: { id: sellerId },
      data: { status: 'ACTIVE', type: 'BUSINESS' },
    });
    await sync();
    expect(await document(id)).toMatchObject({ sellerBusiness: true });
  });

  it('kapatılan üst kategorinin ilanları kalkar; ad değişikliği aranabilir metne yansır', async () => {
    const id = await activeListing({
      sellerId: await seller(),
      categoryId: RENT,
      title: 'Bahçeli ev',
    });
    await sync();
    await db().category.update({ where: { id: HOUSING }, data: { enabled: false } });
    await sync();
    expect(await document(id)).toBeNull();

    await db().category.update({ where: { id: HOUSING }, data: { enabled: true } });
    await db().translation.update({
      where: {
        entity_entityId_locale_field: {
          entity: 'CATEGORY',
          entityId: RENT,
          locale: 'tr',
          field: 'name',
        },
      },
      data: { value: 'Kiralık Konut' },
    });
    await sync();
    expect((await document(id))!.categoryText).toContain('Kiralık Konut');
    await db().translation.update({
      where: {
        entity_entityId_locale_field: {
          entity: 'CATEGORY',
          entityId: RENT,
          locale: 'tr',
          field: 'name',
        },
      },
      data: { value: 'Kiralık' },
    });
  });
});

describe('katalog değişikliği yayılması', () => {
  const pending = async (id: string) =>
    db().searchOutbox.count({ where: { kind: 'LISTING', entityId: id, processedAt: null } });

  it('aynı kategorinin birçok kaydı ilan başına tek bekleyen kayıt açar', async () => {
    // Katalog tohumu bir kategoriye onlarca seçenek çevirisi ekler: her biri bir CATEGORY kaydı.
    const id = await activeListing({ sellerId: await seller(), categoryId: CARS, title: 'Clio' });
    await sync();
    await db().searchOutbox.createMany({
      data: Array.from({ length: 5 }, () => ({ kind: 'CATEGORY' as const, entityId: CARS })),
    });
    await indexer.syncOnce('TR');
    expect(await pending(id)).toBe(1);
  });

  it('kategori kaydından eski bekleyen kayıt ilanı yeniden kuyruğa eklemeyi engellemez', async () => {
    // Eski kayıt yeniden dizinleme işaretinin altında kalabilir ya da başka bir işçide yüklenmiş
    // olabilir: kategori değişikliği yeni bir kayıtla taşınmalı.
    const id = await activeListing({ sellerId: await seller(), categoryId: CARS, title: 'Megane' });
    await sync();
    await db().searchOutbox.create({ data: { kind: 'LISTING', entityId: id } });
    await db().searchOutbox.create({ data: { kind: 'CATEGORY', entityId: CARS } });
    await indexer.syncOnce('TR');
    expect(await pending(id)).toBe(1);
  });
});

describe('yeniden dizinleme ve bakım', () => {
  it('dizini veritabanından kurar, takma adı taşır, eski dizini siler', async () => {
    const id = await activeListing({
      sellerId: await seller(),
      categoryId: EPIN,
      title: 'Steam kod',
    });
    await sync();
    const before = Object.keys(await es.indices.getAlias({ name: alias }));
    await es.delete({ index: alias, id, refresh: true });
    expect(await document(id)).toBeNull();

    expect(await indexer.reindex('TR')).toBe(1);
    await es.indices.refresh({ index: alias });
    expect(await document(id)).not.toBeNull();
    const after = Object.keys(await es.indices.getAlias({ name: alias }));
    expect(after).toHaveLength(1);
    expect(after).not.toEqual(before);
    expect(await es.indices.exists({ index: before[0]! })).toBe(false);
  });

  it('aynı anda ikinci yeniden dizinleme başlamaz', async () => {
    const redis = await h.redis.ready();
    await redis.set('search:reindex:TR', 'other', 'EX', 60);
    expect(await indexer.reindex('TR')).toBeNull();
    await redis.del('search:reindex:TR');
  });

  it('saklama süresi dolan işlenmiş kayıtlar silinir', async () => {
    await activeListing({ sellerId: await seller(), categoryId: EPIN, title: 'Eski kayıt' });
    await sync();
    expect(await db().searchOutbox.count()).toBe(1);
    expect(await indexer.purge('TR', new Date())).toBe(0);
    expect(await indexer.purge('TR', new Date(Date.now() + 25 * 3_600_000))).toBe(1);
  });
});
