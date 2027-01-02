import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { readTable } from '../src/bulk-upload/table-reader.js';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { signedUp, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Excel ile toplu fiyat ve stok güncelleme (ADR-0151): indirilen dosya doldurulup yüklenir.
 * Arada satılan ürünün stoğunun üzerine yazılmaz; geri alma dosyası eski değerleri döndürür.
 */
const TR = 'tr.localhost';
const TSHIRTS = stableId('category:fashion.women.tops.tshirts');
const DAY = 86_400_000;
const HEADER = 'İlan no;Ürün kodu;Beden;Yeni fiyat;Şu anki stok;Yeni stok';

let h: Harness;
const db = () => h.databases.db('TR');
const http = () => request(h.app.getHttpServer());
const bearer = (session: Session) => ({ Authorization: `Bearer ${session.accessToken}` });
const uuid = (publicId: string) => publicId.replace(/^[a-z]{2}_/, '');
const csv = (...rows: string[]) => Buffer.from([HEADER, ...rows].join('\n'));

beforeAll(async () => {
  h = await createHarness();
  await h.app.get(CatalogSeeder).seed('TR');
});
afterAll(async () => {
  await h.close();
});
beforeEach(async () => {
  await h.reset();
});

async function seller(slug: string, withStore = true): Promise<Session> {
  const session = await signedUp(h, TR, `${slug}@example.com`);
  const id = uuid(session.user.id);
  await db().user.update({ where: { id }, data: { kycLevel: 2 } });
  if (withStore) {
    await db().store.create({ data: { userId: id, slug, name: slug } });
    await db().storeSubscription.create({
      data: {
        userId: id,
        plan: 'gallery',
        startsAt: new Date(Date.now() - DAY),
        endsAt: new Date(Date.now() + 30 * DAY),
        renewMonths: 1,
      },
    });
  }
  return session;
}

/** Yayındaki ürün: fotoğrafı, yeri ve zorunlu alanları tam. */
async function product(
  owner: Session,
  sellerCode: string,
  { stock = 5, sizes = [] as readonly (readonly [string, number])[] } = {},
) {
  const place =
    (await db().place.findFirst({ where: { level: 2 } })) ??
    (await db().place.create({
      data: { id: randomUUID(), code: '34-test', level: 2, name: 'Kadıköy', nameLatin: 'Kadikoy' },
    }));
  return db().listing.create({
    data: {
      sellerId: uuid(owner.user.id),
      categoryId: TSHIRTS,
      status: 'ACTIVE',
      publishedAt: new Date(Date.now() - DAY),
      expiresAt: new Date(Date.now() + 30 * DAY),
      title: `Pamuklu tişört ${sellerCode}`,
      description: 'Yüzde yüz pamuk, günlük kullanım için.',
      originalLocale: 'tr',
      attributes: { condition: 'with-tag', size: 's' },
      priceMinor: 10_000n,
      currency: 'TRY',
      delivery: ['SHIPPING'],
      safePayment: true,
      placeId: place.id,
      sellerCode,
      stock: sizes.length > 0 ? sizes.reduce((sum, [, count]) => sum + count, 0) : stock,
      hasVariants: sizes.length > 0,
      variants: {
        create: sizes.map(([size, count], sortOrder) => ({ size, stock: count, sortOrder })),
      },
      photos: {
        create: Array.from({ length: 3 }, (_, sortOrder) => ({
          status: 'READY' as const,
          sortOrder,
          publicKey: `listings/test/${sellerCode}-${sortOrder}`,
          width: 800,
          height: 600,
        })),
      },
    },
  });
}

const download = (session: Session, query = '') =>
  http().get(`/v1/me/price-sheet${query}`).set('Host', TR).set(bearer(session));
const upload = (session: Session, file: Buffer, query: Record<string, string> = {}) =>
  http()
    .post('/v1/me/price-sheet')
    .query(query)
    .set('Host', TR)
    .set(bearer(session))
    .set('Content-Type', 'application/octet-stream')
    .send(file);

describe('toplu fiyat ve stok', () => {
  it('dosya seçenekleri ayrı satırda indirir; stoğu azalanlar süzülür; mağazasız kapalıdır', async () => {
    const owner = await seller('indiren');
    await product(owner, 'BOL', { stock: 50 });
    await product(owner, 'BEDEN', {
      sizes: [
        ['s', 1],
        ['m', 30],
      ],
    });
    const all = await download(owner).expect(200);
    expect(all.body).toMatchObject({ listings: 2, next: null, name: 'argus-fiyat-ve-stok.xlsx' });
    const [header, ...rows] = readTable(Buffer.from(all.body.file, 'base64'), 'tr');
    expect(header!.cells).toEqual(
      expect.arrayContaining(['İlan no', 'Yeni fiyat', 'Şu anki stok', 'Yeni stok']),
    );
    expect(rows).toHaveLength(3);
    expect(rows[0]!.cells).toEqual(expect.arrayContaining(['BOL', 100, 50]));

    const low = await download(owner, '?scope=low').expect(200);
    expect(low.body.listings).toBe(1);

    const other = await seller('baskasi');
    expect((await download(other).expect(200)).body.listings).toBe(0);
    const plain = await seller('magazasiz', false);
    expect((await download(plain).expect(409)).body.code).toBe('listing.errors.bulkStoreOnly');
    expect((await upload(plain, csv())).body.code).toBe('listing.errors.bulkStoreOnly');
  });

  it('önizleme yazmaz; onay uygular, geri alma dosyası eski değerleri döndürür', async () => {
    const owner = await seller('guncelleyen');
    const plain = await product(owner, 'DUZ');
    const sized = await product(owner, 'BEDENLI', {
      sizes: [
        ['s', 2],
        ['m', 3],
      ],
    });
    const file = csv(
      `${plain.number};;;89,90;5;12`,
      `;bedenli;S;;2;0`,
      `;BEDENLI;M;120;;`,
      `;YOK;;10;;`,
    );
    const preview = await upload(owner, file).expect(200);
    expect(preview.body).toMatchObject({ missing: [], untouched: 0, updated: 0, undo: null });
    expect(preview.body.products).toMatchObject([
      {
        code: 'DUZ',
        prices: [{ label: '', from: { amountMinor: 10_000 }, to: { amountMinor: 8_990 } }],
        stocks: [{ label: '', from: 5, to: 12 }],
        applied: false,
      },
      {
        code: 'BEDENLI',
        prices: [{ label: 'M', from: { amountMinor: 10_000 }, to: { amountMinor: 12_000 } }],
        stocks: [{ label: 'S', from: 2, to: 0 }],
      },
      { code: 'YOK', issues: [{ line: 5, column: 'İlan no', code: 'notFound' }] },
    ]);
    expect(await db().listing.findUnique({ where: { id: plain.id } })).toMatchObject({
      priceMinor: 10_000n,
      stock: 5,
    });

    const applied = await upload(owner, file, { commit: '1' }).expect(200);
    expect(applied.body.updated).toBe(2);
    expect(await db().listing.findUnique({ where: { id: plain.id } })).toMatchObject({
      priceMinor: 8_990n,
      stock: 12,
      status: 'ACTIVE',
    });
    const sizes = async () =>
      (
        await db().listingVariant.findMany({
          where: { listingId: sized.id },
          orderBy: { sortOrder: 'asc' },
        })
      ).map(({ stock, extraMinor }) => [stock, extraMinor]);
    expect(await db().listing.findUnique({ where: { id: sized.id } })).toMatchObject({
      stock: 3,
      priceMinor: 10_000n,
    });
    expect(await sizes()).toEqual([
      [0, 0n],
      [3, 2_000n],
    ]);
    expect(await db().listingPriceChange.count({ where: { listingId: plain.id } })).toBe(1);

    const undo = Buffer.from(applied.body.undo.file, 'base64');
    const back = await upload(owner, undo, { commit: '1' }).expect(200);
    expect(back.body.updated).toBe(2);
    expect(await db().listing.findUnique({ where: { id: plain.id } })).toMatchObject({
      priceMinor: 10_000n,
      stock: 5,
    });
    expect(await sizes()).toEqual([
      [2, 0n],
      [3, 0n],
    ]);
  });

  it('arada satılan ürünün adedi ve onaysız büyük fiyat değişikliği uygulanmaz', async () => {
    const owner = await seller('dikkatli');
    const sold = await product(owner, 'SATILDI');
    const typo = await product(owner, 'SIFIR');
    await db().listing.update({ where: { id: sold.id }, data: { stock: 4 } });
    const file = csv(`${sold.number};;;;5;9`, `${typo.number};;;10;;`);

    const first = await upload(owner, file, { commit: '1' }).expect(200);
    expect(first.body).toMatchObject({ updated: 0, undo: null });
    expect(first.body.products).toMatchObject([
      { issues: [{ column: 'Yeni stok', code: 'stale', now: 4 }] },
      { large: true, applied: false, issues: [] },
    ]);
    const sure = await upload(owner, file, { commit: '1', large: '1' }).expect(200);
    expect(sure.body.updated).toBe(1);
    expect(await db().listing.findUnique({ where: { id: typo.id } })).toMatchObject({
      priceMinor: 1_000n,
    });
    expect(await db().listing.findUnique({ where: { id: sold.id } })).toMatchObject({ stock: 4 });
  });

  it('başkasının ilanı numarasıyla değiştirilemez; eksik sütun söylenir', async () => {
    const [owner, thief] = [await seller('sahibi'), await seller('yabanci')];
    const mine = await product(owner, 'BENIM');
    const tried = await upload(thief, csv(`${mine.number};BENIM;;1;;`), {
      commit: '1',
      large: '1',
    }).expect(200);
    expect(tried.body.products[0].issues[0].code).toBe('notFound');
    expect(tried.body.products[0].title).toBe('');
    const missing = await upload(owner, Buffer.from('Ürün kodu;Yeni stok\nBENIM;3')).expect(200);
    expect(missing.body.missing).toEqual(['Şu anki stok']);
  });
});
