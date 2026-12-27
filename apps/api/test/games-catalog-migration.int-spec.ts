import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { stableId } from '../src/catalog/seed/stable-id.js';
import { signedUp } from './int/flows.js';
import { createHarness, type Harness } from './int/harness.js';

/**
 * Giydirme e1 veri geçişi: türlerin kendi `game` ve `platform` alanları kökteki tek alana taşınır.
 * Test, veritabanını geçişten önceki hâline getirir ve geçişin veri bölümünü olduğu gibi çalıştırır.
 */
const GAME = stableId('attribute:digital:game');
const DIGITAL = stableId('category:digital');
const DATA = readFileSync(
  resolve(import.meta.dirname, '../prisma/migrations/20270321090000_games_catalog/migration.sql'),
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

/** Eski katalogdaki alan: türün kendi listesi ve üç dilde adları. */
async function oldAttribute(category: string, key: string, values: readonly string[]) {
  const attributeId = randomUUID();
  await db().attributeDefinition.create({
    data: {
      id: attributeId,
      categoryId: stableId(`category:digital.${category}`),
      key,
      type: 'SELECT',
      required: true,
      filterable: true,
      sortOrder: 100,
    },
  });
  await db().translation.create({
    data: { entity: 'ATTRIBUTE', entityId: attributeId, locale: 'tr', field: 'name', value: key },
  });
  const ids = new Map<string, string>();
  for (const value of values) {
    const id = randomUUID();
    ids.set(value, id);
    await db().attributeOption.create({ data: { id, attributeId, value } });
    await db().translation.create({
      data: {
        entity: 'OPTION',
        entityId: id,
        locale: 'tr',
        field: 'name',
        value: `${category} ${value}`,
      },
    });
  }
  return { attributeId, ids };
}

it('oyun ve platform tek listeye taşınır; ilan ve kayıtlı arama birlikte çevrilir', async () => {
  await h.reset();
  await db().$executeRawUnsafe(
    'TRUNCATE "Translation", "AttributeOption", "AttributeDefinition", "CategorySlug", "Category" CASCADE',
  );
  await seed();
  // Geçişten önceki katalog: kökte oyun yok, her türün kendi listesi var.
  await db().attributeDefinition.deleteMany({ where: { optionsFromId: GAME } });
  await db().attributeDefinition.deleteMany({
    where: { categoryId: DIGITAL, key: { in: ['game', 'gameServer'] } },
  });
  await db().translation.deleteMany({ where: { entityId: GAME } });
  const epin = await oldAttribute('epin', 'game', ['valorant', 'other']);
  const items = await oldAttribute('items', 'game', ['valorant', 'panelden-eklenen']);
  const cards = await oldAttribute('giftCards', 'platform', ['steam', 'other']);
  // Personelin eklediği alanlar: silinen seçeneğe ve eski `platform` alanına bağlı.
  const dependent = async (category: string, key: string, dependsOn: string, parent: string) => {
    const field = await oldAttribute(category, key, [`${key}-1`]);
    await db().attributeDefinition.update({
      where: { id: field.attributeId },
      data: { dependsOn },
    });
    const optionId = field.ids.get(`${key}-1`)!;
    await db().attributeOption.update({
      where: { id: optionId },
      data: { parentOptionId: parent },
    });
    return { attributeId: field.attributeId, optionId };
  };
  const rank = await dependent('items', 'rank', 'game', items.ids.get('valorant')!);
  const region = await dependent('giftCards', 'region', 'platform', cards.ids.get('other')!);
  await db().category.update({
    where: { key: 'digital.items' },
    data: { sortOrder: 4 },
  });
  await db().category.update({ where: { key: 'digital.giftCards' }, data: { sortOrder: 33 } });

  const seller = await signedUp(h, 'tr.localhost', 'oyun@example.com');
  const userId = seller.user.id.replace(/^[a-z]{2}_/, '');
  const listing = async (category: string, attributes: object) => {
    const id = randomUUID();
    await db().listing.create({
      data: {
        id,
        sellerId: userId,
        categoryId: stableId(`category:digital.${category}`),
        title: 'Geçiş ilanı',
        description: 'Geçişten önceki ilan',
        currency: 'TRY',
        originalLocale: 'tr',
        attributes,
      },
    });
    return id;
  };
  const card = await listing('giftCards', { deliveryType: 'instant', platform: 'steam' });
  const pin = await listing('epin', { game: 'valorant', denomination: '1000 VP' });
  const saved = await db().savedSearch.create({
    data: {
      userId,
      name: 'Steam',
      categoryId: stableId('category:digital.giftCards'),
      filters: { attributes: { platform: { values: ['steam'] } }, priceMax: 5 },
    },
  });

  await runData();
  await seed();
  await expect(seed()).resolves.toEqual({ categories: 0, attributes: 0, options: 0 });

  const attributes = async (id: string) =>
    (await db().listing.findUniqueOrThrow({ where: { id } })).attributes;
  expect(await attributes(card)).toEqual({ deliveryType: 'instant', game: 'steam' });
  expect(await attributes(pin)).toEqual({ game: 'valorant', denomination: '1000 VP' });
  const search = await db().savedSearch.findUniqueOrThrow({ where: { id: saved.id } });
  expect(search.filters).toEqual({ attributes: { game: { values: ['steam'] } }, priceMax: 5 });

  // E-pin listesindeki seçenek kimliğini korur, panelden eklenen de taşınır; yinelenen silinir.
  const option = (value: string) =>
    db().attributeOption.findUniqueOrThrow({
      where: { attributeId_value: { attributeId: GAME, value } },
    });
  expect((await option('valorant')).id).toBe(epin.ids.get('valorant'));
  expect((await option('panelden-eklenen')).id).toBe(items.ids.get('panelden-eklenen'));
  expect((await option('steam')).id).toBe(cards.ids.get('steam'));
  const parentOf = async (id: string) =>
    (await db().attributeOption.findUniqueOrThrow({ where: { id } })).parentOptionId;
  expect(await parentOf(rank.optionId)).toBe(epin.ids.get('valorant'));
  expect(await parentOf(region.optionId)).toBe((await option('other')).id);
  expect(
    await db().attributeDefinition.findUniqueOrThrow({ where: { id: region.attributeId } }),
  ).toMatchObject({ dependsOn: 'game' });
  const gone = [items.ids.get('valorant')!, cards.ids.get('other')!];
  expect(await db().attributeOption.count({ where: { id: { in: gone } } })).toBe(0);
  expect(
    await db().translation.count({
      where: {
        entityId: { in: [...gone, epin.attributeId, items.attributeId, cards.attributeId] },
      },
    }),
  ).toBe(0);
  expect(await db().attributeDefinition.count({ where: { key: 'platform' } })).toBe(0);

  // Sıra yeni kuruluma uyar; panelde değiştirilen sıra korunur.
  const order = async (key: string) =>
    (await db().category.findUniqueOrThrow({ where: { key } })).sortOrder;
  expect(await order('digital.items')).toBe(4);
  expect(await order('digital.giftCards')).toBe(33);
}, 120_000);
