import { randomUUID } from 'node:crypto';
import type { Client } from '@elastic/elasticsearch';
import sharp from 'sharp';
import request from 'supertest';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { variantKey } from '../src/listings/listing-photos.js';
import { EmbeddingQueue } from '../src/photo-search/embedding.queue.js';
import { ImageEmbedder } from '../src/photo-search/image-embedder.js';
import { PhotoEmbeddings } from '../src/photo-search/photo-embeddings.service.js';
import { PHOTO_SEARCH_MAX_BYTES } from '../src/photo-search/photo-search.controller.js';
import { packVector, VECTOR_SIZE } from '../src/photo-search/photo-vector.js';
import { PlacesService } from '../src/places/places.service.js';
import { SearchIndexService } from '../src/search/search-index.service.js';
import { SearchIndexer } from '../src/search/search-indexer.service.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Rakip 3c: fotoğrafla arama (ADR-0124) gerçek PostgreSQL, Redis ve Elasticsearch ile. Model
 * yerine fotoğrafın rengi kullanılır: benzer renk, benzer özet. Gerçek model duman testindedir.
 */
const TR = 'tr.localhost';
const CARS = stableId('category:vehicles.cars');
const EPIN = stableId('category:digital.epin');

let h: Harness;
let indexer: SearchIndexer;
let es: Client;
let alias: string;
let sellerId: string;
const db = () => h.databases.db('TR');
const http = () => request(h.app.getHttpServer());
const sync = () => indexer.drain('TR', { refresh: true });

const photo = (background: string) =>
  sharp({ create: { width: 64, height: 64, channels: 3, background } })
    .png()
    .toBuffer();

async function colourVector(image: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const { data } = await sharp(image)
    .resize(1, 1)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return packVector(Float32Array.from({ length: VECTOR_SIZE }, (_, i) => data[i % 3]! / 255));
}

beforeAll(async () => {
  h = await createHarness({
    LISTING_REVIEW_MODE: 'auto',
    OCR_ENABLED: 'false',
    IMAGE_MODEL_PATH: '/test/model.onnx',
  });
  await h.app.get(CatalogSeeder).seed('TR');
  await h.app.get(PlacesService).import('TR');
  indexer = h.app.get(SearchIndexer);
  const index = h.app.get(SearchIndexService);
  es = index.client;
  alias = index.alias('TR');
  vi.spyOn(h.app.get(ImageEmbedder), 'embed').mockImplementation(colourVector);
});
afterAll(async () => {
  const indices = Object.keys(await es.indices.get({ index: `${alias}-*` }));
  if (indices.length > 0) await es.indices.delete({ index: indices });
  await h.close();
});
beforeEach(async () => {
  await h.reset();
  await indexer.reindex('TR');
  const user = await db().user.create({
    data: {
      market: 'TR',
      locale: 'tr',
      emailHash: `hash-${randomUUID()}`,
      emailEnc: 'enc',
      passwordHash: 'hash',
      status: 'ACTIVE',
    },
  });
  sellerId = user.id;
});

/** Vitrin fotoğrafı depoda, görsel özeti henüz hesaplanmamış yayındaki ilan. */
async function listing(title: string, background: string, categoryId = CARS) {
  const created = await db().listing.create({
    data: {
      sellerId,
      categoryId,
      title,
      description: 'Açıklama metni en az birkaç kelime içerir.',
      originalLocale: 'tr',
      currency: 'TRY',
      status: 'ACTIVE',
      publishedAt: new Date(),
      attributes: {},
    },
  });
  const publicKey = `public/listings/${created.id}/p`;
  h.storage.upload(variantKey(publicKey, 800), await photo(background), 'image/webp');
  const { id } = await db().listingPhoto.create({
    data: { listingId: created.id, sortOrder: 0, status: 'READY', publicKey },
  });
  return { id: created.id, photoId: id };
}

const upload = (image: Buffer, type = 'image/png') =>
  http().post('/v1/search/photo').set('Host', TR).set('Content-Type', type).send(image);
const search = (query: Record<string, string>, status = 200) =>
  http()
    .get('/v1/search')
    .query(query)
    .set('Host', TR)
    .expect(status)
    .then((response) => response.body);
const ids = async (query: Record<string, string>) =>
  ((await search(query)).items as { id: string }[]).map((item) => item.id);

describe('fotoğrafla arama', () => {
  it('ilan sıraya girer, özeti yazılınca dizine geçer; en benzeyen önce gelir', async () => {
    const queued = vi.spyOn(h.app.get(EmbeddingQueue), 'request');
    const red = await listing('Kırmızı', '#d01020');
    const orange = await listing('Turuncu', '#d06020');
    const blue = await listing('Mavi', '#1020d0');
    await sync();
    const asked = queued.mock.calls.flatMap(([, photoIds]) => [...photoIds]);
    expect(asked.sort()).toEqual([red.photoId, orange.photoId, blue.photoId].sort());

    const { body } = await upload(await photo('#d81828')).expect(200);
    // Özet yazılana kadar sonuç yok; ilanın kendisi aramada görünür.
    expect(await ids({ similarTo: body.id })).toEqual([]);
    expect(await ids({})).toHaveLength(3);

    for (const { photoId } of [red, orange, blue]) {
      await expect(h.app.get(PhotoEmbeddings).process('TR', photoId)).resolves.toBe('stored');
    }
    queued.mockClear();
    await sync();
    expect(queued.mock.calls.flatMap(([, photoIds]) => [...photoIds])).toEqual([]);
    const found = await ids({ similarTo: body.id });
    expect(found.slice(0, 2)).toEqual([red.id, orange.id]);
    // Hiç benzemeyen gelmez.
    expect(found).not.toContain(blue.id);
  });

  it('süzgeçler ve metin benzerlerin içinde daraltır', async () => {
    const car = await listing('Clio', '#208040');
    const pin = await listing('Hediye kartı', '#208040', EPIN);
    for (const { photoId } of [car, pin]) {
      await h.app.get(PhotoEmbeddings).process('TR', photoId);
    }
    await sync();
    const { body } = await upload(await photo('#208040')).expect(200);
    expect((await ids({ similarTo: body.id })).sort()).toEqual([car.id, pin.id].sort());
    expect(await ids({ similarTo: body.id, category: CARS })).toEqual([car.id]);
    expect(await ids({ similarTo: body.id, q: 'hediye' })).toEqual([pin.id]);
  });

  it('okunamayan dosya, büyük gövde ve süresi dolmuş arama anlaşılır hata verir', async () => {
    expect((await upload(Buffer.from('x'), 'text/plain')).status).toBe(415);
    const large = await upload(Buffer.alloc(PHOTO_SEARCH_MAX_BYTES + 1), 'image/jpeg');
    expect(large.status).toBe(413);
    const expired = await search({ similarTo: randomUUID() }, 410);
    expect(expired.message).toContain('süresi doldu');
  });
});
