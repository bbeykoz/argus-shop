import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { signedUp } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Giydirme b4 veri geçişi: arsa ve iş yeri ilanları "Satılık" altına taşınır. Test, veritabanını
 * geçişten önceki hâline getirir ve geçiş dosyasını olduğu gibi çalıştırır.
 */
const id = (key: string) => stableId(`category:realEstate.${key}`);
const ROOT = stableId('category:realEstate');
const SQL = readFileSync(
  resolve(
    import.meta.dirname,
    '../prisma/migrations/20270320090000_property_categories/migration.sql',
  ),
  'utf8',
);

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

const db = () => h.databases.db('TR');
const seed = () => h.app.get(CatalogSeeder).seed('TR');
async function runMigration() {
  const statements = SQL.replace(/^--.*$/gm, '')
    .replace('BEGIN;', '')
    .replace('COMMIT;', '')
    .split(/;\s*\n/);
  for (const sql of statements) if (sql.trim()) await db().$executeRawUnsafe(sql);
}

it('arsa ve iş yeri ilanları satılık altına taşınır; adresler ve sıra yeni kurulumla aynı', async () => {
  await h.reset();
  await db().$executeRawUnsafe(
    'TRUNCATE "Translation", "AttributeOption", "AttributeDefinition", "CategorySlug", "Category" CASCADE',
  );
  await seed();
  const order = async () =>
    (
      await db().category.findMany({
        where: { parentId: ROOT },
        orderBy: { sortOrder: 'asc' },
        select: { key: true, sortOrder: true },
      })
    ).map((c) => `${c.sortOrder} ${c.key}`);
  const fresh = await order();
  const housingFields = async () =>
    (
      await db().attributeDefinition.findMany({
        where: { categoryId: id('housing') },
        orderBy: { sortOrder: 'asc' },
        select: { key: true, sortOrder: true },
      })
    ).map((a) => `${a.sortOrder} ${a.key}`);
  const freshFields = await housingFields();

  // Geçişten önceki ağaç: konut (satılık, kiralık), arsa, iş yeri; son ikisi yaprak.
  await db().category.deleteMany({
    where: { parentId: { in: ['land', 'commercial', 'building', 'timeshare', 'tourism'].map(id) } },
  });
  await db().category.deleteMany({
    where: { id: { in: ['projects', 'building', 'timeshare', 'tourism'].map(id) } },
  });
  await db().category.update({ where: { id: id('land') }, data: { sortOrder: 1 } });
  await db().category.update({ where: { id: id('commercial') }, data: { sortOrder: 2 } });

  await db().attributeDefinition.deleteMany({
    where: { categoryId: id('housing'), key: { in: ['propertyType', 'floorCount'] } },
  });
  for (const [index, key] of ['rooms', 'buildingAge', 'floor', 'heating', 'duesMonthly'].entries())
    await db().attributeDefinition.update({
      where: { categoryId_key: { categoryId: id('housing'), key } },
      data: { sortOrder: 100 + index },
    });

  const seller = await signedUp(h, 'tr.localhost', 'arsa@example.com');
  const sellerId = seller.user.id.replace(/^[a-z]{2}_/, '');
  const listing = async (category: string, status: 'ACTIVE' | 'DRAFT') => {
    const listingId = randomUUID();
    await db().listing.create({
      data: {
        id: listingId,
        sellerId,
        categoryId: id(category),
        title: `Eski ilan ${category}`,
        description: 'Geçişten önceki ilan',
        currency: 'TRY',
        originalLocale: 'tr',
        status,
        attributes: { area: 500 },
      },
    });
    return listingId;
  };
  const land = await listing('land', 'ACTIVE');
  const shop = await listing('commercial', 'DRAFT');
  const flat = await listing('housing.rent', 'ACTIVE');
  const saved = await db().savedSearch.create({
    data: { userId: sellerId, name: 'Arsa', categoryId: id('land'), filters: { priceMin: 1 } },
  });
  await db().searchOutbox.deleteMany({});

  await runMigration();
  // Yeniden dizinleme aynı işlemde sıraya girer (yalnızca yayındaki ilan).
  const queued = await db().searchOutbox.findMany({ where: { kind: 'LISTING' } });
  expect(queued.map((row) => row.entityId)).toEqual([land]);

  await seed();
  await expect(seed()).resolves.toEqual({ categories: 0, attributes: 0, options: 0 });

  const categoryOf = async (listingId: string) =>
    (await db().listing.findUniqueOrThrow({ where: { id: listingId } })).categoryId;
  expect(await categoryOf(land)).toBe(id('land.sale'));
  expect(await categoryOf(shop)).toBe(id('commercial.sale'));
  expect(await categoryOf(flat)).toBe(id('housing.rent'));
  // Kayıtlı arama üst kategoride kalır: alt kategorileri de kapsar.
  expect((await db().savedSearch.findUniqueOrThrow({ where: { id: saved.id } })).categoryId).toBe(
    id('land'),
  );

  const moved = await db().category.findUniqueOrThrow({
    where: { id: id('land.sale') },
    include: { slugs: true },
  });
  expect(moved).toMatchObject({
    parentId: id('land'),
    path: `/${ROOT}/${id('land')}/${id('land.sale')}/`,
    depth: 2,
    listingType: 'REAL_ESTATE',
    sortOrder: 0,
  });
  expect(moved.slugs.find((s) => s.locale === 'tr')?.slug).toBe('arsa-satilik');
  expect(await order()).toEqual(fresh);
  expect(await housingFields()).toEqual(freshFields);

  // Boş ya da geçmiş veritabanında yeniden çalışması bir şey değiştirmez.
  await runMigration();
  expect(await order()).toEqual(fresh);
  expect(await housingFields()).toEqual(freshFields);
}, 120_000);
