import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { signedUp } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Giydirme b3 veri geçişi: `model` alanı `series` olur. Test, veritabanını geçişten önceki hâline
 * getirir ve geçiş dosyasının veri bölümünü olduğu gibi çalıştırır.
 */
const CARS = stableId('category:vehicles.cars');
const OLD = stableId('attribute:vehicles.cars:model');
const SERIES = stableId('attribute:vehicles.cars:series');
const DATA = readFileSync(
  resolve(import.meta.dirname, '../prisma/migrations/20270319090000_vehicle_series/migration.sql'),
  'utf8',
).split('-- VERİ')[1]!;

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

const db = () => h.databases.db('TR');
const seed = () => h.app.get(CatalogSeeder).seed('TR');
async function runData() {
  const statements = `--${DATA}`
    .replace(/^.*--.*$/gm, '')
    .replace('COMMIT;', '')
    .split(/;\s*\n/);
  for (const sql of statements) if (sql.trim()) await db().$executeRawUnsafe(sql);
}

it('eski ilan ve kayıtlı arama seriye çevrilir; tohum eksikleri tamamlar, tekrarı bir şey eklemez', async () => {
  await h.reset();
  await db().$executeRawUnsafe(
    'TRUNCATE "Translation", "AttributeOption", "AttributeDefinition", "CategorySlug", "Category" CASCADE',
  );
  await seed();
  // Geçişten önceki katalog: yalnızca marka ve `model` (7 marka, 21 değer).
  await db().attributeDefinition.deleteMany({ where: { optionsFromId: { not: null } } });
  await db().attributeDefinition.deleteMany({
    where: { categoryId: CARS, key: { in: ['model', 'powerHp', 'engineCc'] } },
  });
  // Eski sıra: aradaki alanlar yoktu. Yoksa geçişten sonra `body` ve `powerHp` aynı sıraya düşer.
  await db().attributeDefinition.updateMany({
    where: { categoryId: CARS, key: { in: ['gear', 'body'] } },
    data: { sortOrder: { decrement: 1 } },
  });
  await db().attributeDefinition.updateMany({
    where: { categoryId: CARS, sortOrder: { gt: 104 } },
    data: { sortOrder: { decrement: 3 } },
  });
  await db().attributeOption.deleteMany({
    where: { attributeId: SERIES, value: { notIn: ['renault-clio', 'bmw-3-series', 'bmw-x3'] } },
  });
  await db().attributeOption.updateMany({ where: { attributeId: SERIES }, data: { sortOrder: 0 } });
  await db().attributeDefinition.update({
    where: { id: SERIES },
    data: { id: OLD, key: 'model', sortOrder: 101 },
  });
  await db().translation.deleteMany({ where: { entityId: OLD } });
  await db().$executeRaw`UPDATE "Translation" SET "entityId" = ${OLD}::uuid,
    "value" = CASE WHEN "locale" = 'bg' THEN 'Модел' ELSE 'Model' END
    WHERE "entityId" = ${SERIES}::uuid`;
  const three = (await db().attributeOption.findFirst({ where: { value: 'bmw-3-series' } }))!;
  await db().translation.updateMany({ where: { entityId: three.id }, data: { value: '3 Series' } });

  const seller = await signedUp(h, 'tr.localhost', 'seri@example.com');
  const userId = seller.user.id.replace(/^[a-z]{2}_/, '');
  const listingId = randomUUID();
  await db().listing.create({
    data: {
      id: listingId,
      sellerId: userId,
      categoryId: CARS,
      title: 'Renault Clio',
      description: 'Geçişten önceki ilan',
      currency: 'TRY',
      originalLocale: 'tr',
      attributes: { brand: 'renault', model: 'renault-clio', km: 10 },
    },
  });
  const saved = await db().savedSearch.create({
    data: {
      userId,
      name: 'Clio',
      categoryId: CARS,
      filters: { attributes: { model: { values: ['renault-clio'] }, km: { max: 5 } }, priceMin: 1 },
    },
  });

  await runData();
  await seed();
  await expect(seed()).resolves.toEqual({ categories: 0, attributes: 0, options: 0 });

  const listing = await db().listing.findUniqueOrThrow({ where: { id: listingId } });
  expect(listing.attributes).toEqual({ brand: 'renault', series: 'renault-clio', km: 10 });
  const search = await db().savedSearch.findUniqueOrThrow({ where: { id: saved.id } });
  expect(search.filters).toEqual({
    attributes: { series: { values: ['renault-clio'] }, km: { max: 5 } },
    priceMin: 1,
  });

  // Eski seçenek kimliğini korur, yeni listede yerini alır; etiketler dile göredir.
  const kept = await db().attributeOption.findUniqueOrThrow({ where: { id: three.id } });
  expect(kept).toMatchObject({ attributeId: SERIES, value: 'bmw-3-series' });
  const names = async (id: string) =>
    Object.fromEntries(
      (await db().translation.findMany({ where: { entityId: id, field: 'name' } })).map((t) => [
        t.locale,
        t.value,
      ]),
    );
  expect(await names(three.id)).toEqual({ tr: '3 Serisi', bg: 'Серия 3', en: '3 Series' });
  expect(await names(SERIES)).toEqual({ tr: 'Seri', bg: 'Серия', en: 'Series' });
  expect(await names(OLD)).toEqual({ tr: 'Model', bg: 'Модел', en: 'Model' });

  const bmw = await db().attributeOption.findMany({
    where: { attributeId: SERIES, value: { startsWith: 'bmw-' } },
    orderBy: { sortOrder: 'asc' },
    select: { value: true },
  });
  const order = bmw.map((o) => o.value);
  expect(order.indexOf('bmw-3-series')).toBe(order.indexOf('bmw-4-series') - 1);
  expect(order.at(-1)).toBe('bmw-other');

  // Formdaki sıra yeni kurulumla aynıdır.
  const definitions = await db().attributeDefinition.findMany({
    where: { categoryId: CARS },
    orderBy: { sortOrder: 'asc' },
    select: { key: true },
  });
  expect(definitions.slice(0, 8).map((d) => d.key)).toEqual([
    'brand',
    'series',
    'model',
    'gear',
    'body',
    'powerHp',
    'engineCc',
    'equipment',
  ]);
}, 120_000);
