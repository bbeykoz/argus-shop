import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { readTable } from '../src/bulk-upload/table-reader.js';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { signedUp, type Session } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Excel ile toplu yükleme (ADR-0139): şablon, denetim, taslak oluşturma. Aynı kodun satırları tek
 * ürünün bedenleridir; aynı dosya ikinci kez yüklenince ürün yinelenmez.
 */
const TR = 'tr.localhost';
const TSHIRTS = stableId('category:fashion.women.tops.tshirts');
const DAY = 86_400_000;
const TEXT = 'Yüzde yüz pamuk, günlük kullanım.';
const HEADER = 'Ürün kodu;Ürün adı;Açıklama;Fiyat;Stok;Kullanım durumu;Beden;Renk';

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

const place = async () =>
  (await db().place.findFirst({ where: { level: 2 } })) ??
  (await db().place.create({
    data: { id: randomUUID(), code: '34-test', level: 2, name: 'Kadıköy', nameLatin: 'Kadikoy' },
  }));

const upload = async (session: Session, file: Buffer, commit = false, category = TSHIRTS) =>
  http()
    .post('/v1/me/bulk-upload')
    .query({
      category,
      place: (await place()).id,
      parcel: 'S',
      payer: 'SELLER',
      commit: commit ? '1' : '0',
    })
    .set('Host', TR)
    .set(bearer(session))
    .set('Content-Type', 'application/octet-stream')
    .send(file);

describe('toplu yükleme', () => {
  it('şablon kategorinin alanlarıyla iner; mağazasız satıcıya kapalıdır', async () => {
    const owner = await seller('sablon');
    const { body } = await http()
      .get(`/v1/me/bulk-upload/template?category=${TSHIRTS}`)
      .set('Host', TR)
      .set(bearer(owner))
      .expect(200);
    expect(body.name).toMatch(/^argus-.+\.xlsx$/);
    const [header] = readTable(Buffer.from(body.file, 'base64'), 'tr');
    expect(header!.cells).toEqual(
      expect.arrayContaining(['Ürün kodu *', 'Fiyat *', 'Beden *', 'Kullanım durumu *', 'Renk']),
    );

    const plain = await seller('magazasiz', false);
    await http()
      .get(`/v1/me/bulk-upload/template?category=${TSHIRTS}`)
      .set('Host', TR)
      .set(bearer(plain))
      .expect(409);
    expect((await upload(plain, csv(), true)).body.code).toBe('listing.errors.bulkStoreOnly');
  });

  it('önizleme yazmaz; onayda hatasızlar taslak olur ve ikinci yükleme yinelemez', async () => {
    const owner = await seller('toplu');
    const file = csv(
      `ts-1;Pamuklu beyaz tişört;${TEXT};1.250,50;3;Etiketli;S;Beyaz`,
      'ts-1;;;;4;;M;Beyaz',
      `TS-2;Çizgili yazlık tişört;${TEXT};300;5;Etiketli;L;`,
      `TS-3;Hatalı tişört ürünü;${TEXT};;5;Etiketli;Dev;`,
    );
    const preview = await upload(owner, file);
    expect(preview.status).toBe(200);
    expect(preview.body.missing).toEqual([]);
    expect(preview.body.created).toBe(0);
    expect(preview.body.products).toMatchObject([
      { code: 'TS-1', stock: 7, variants: 2, issues: [], listingId: null },
      { code: 'TS-2', stock: 5, variants: 0, issues: [] },
      {
        code: 'TS-3',
        issues: [
          { line: 5, column: 'Fiyat', code: 'required' },
          { line: 5, column: 'Beden', code: 'invalid' },
        ],
      },
    ]);
    expect(await db().listing.count()).toBe(0);

    const created = await upload(owner, file, true);
    expect(created.body.created).toBe(2);
    const rows = await db().listing.findMany({
      orderBy: { sellerCode: 'asc' },
      include: { variants: { orderBy: { sortOrder: 'asc' } } },
    });
    expect(rows).toMatchObject([
      {
        sellerCode: 'TS-1',
        status: 'DRAFT',
        priceMinor: 125_050n,
        stock: 7,
        hasVariants: true,
        shippingPayer: 'SELLER',
        delivery: ['SHIPPING'],
        safePayment: true,
        variants: [
          { size: 's', stock: 3 },
          { size: 'm', stock: 4 },
        ],
      },
      { sellerCode: 'TS-2', stock: 5, hasVariants: false, variants: [] },
    ]);

    const again = await upload(owner, file, true);
    expect(again.body.created).toBe(0);
    expect(again.body.products[0]).toMatchObject({ listingId: rows[0]!.id, status: 'DRAFT' });
    expect(await db().listing.count()).toBe(2);
  });

  it('aynı dosya aynı anda iki kez onaylanırsa ürün bir kez oluşur', async () => {
    const owner = await seller('cift');
    await place();
    const file = csv(`A1;Pamuklu beyaz tişört;${TEXT};100;1;Etiketli;S;`);
    const results = await Promise.all([upload(owner, file, true), upload(owner, file, true)]);
    expect(results.map((r) => r.status)).toEqual([200, 200]);
    expect(results.reduce((sum, r) => sum + r.body.created, 0)).toBe(1);
    expect(await db().listing.count()).toBe(1);
  });

  it('eksik sütun, okunmayan dosya ve kargosuz kategori açıklanır', async () => {
    const owner = await seller('hatali');
    const missing = await upload(owner, Buffer.from('Ürün kodu;Ürün adı\nA;B'));
    expect(missing.body.products).toEqual([]);
    expect(missing.body.missing).toEqual(expect.arrayContaining(['Fiyat', 'Beden']));

    const broken = await upload(owner, Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]));
    expect(broken.status).toBe(400);
    expect(broken.body.code).toBe('listing.errors.bulkUnreadable');

    const large = await upload(owner, Buffer.alloc(2 * 1024 * 1024 + 1, 'a'));
    expect(large.body.code).toBe('listing.errors.bulkTooLarge');

    const parent = await upload(owner, csv(), false, stableId('category:fashion.women.tops'));
    expect(parent.body.code).toBe('listing.errors.bulkCategory');
  });
});
