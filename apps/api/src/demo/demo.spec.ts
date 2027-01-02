import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { seededCatalog } from '../../test/catalog-helpers.js';
import { MemoryStorage } from '../../test/memory-storage.js';
import { loadBenchCorpus, type BenchCategory } from '../bench/bench-corpus.js';
import { CATALOG, type SeedAttribute, type SeedCategory } from '../catalog/seed/catalog.data.js';
import type { Database } from '../infra/database-router.js';
import { processImage } from '../listings/image-processor.js';
import type { PlaceRow } from '../places/places.service.js';
import sharp from 'sharp';
import {
  byPrefix,
  demoPrice,
  priceLevel,
  roundPrice,
  storeOnly,
  type DemoLocale,
} from './demo-content.js';
import {
  createDemoListings,
  demoOwnListings,
  demoVariantRows,
  demoVariants,
} from './demo-listings.js';
import { demoModels } from './demo-models.js';
import { photoSubjects } from './demo-photos.js';
import { sceneSvg, SCENES } from './demo-scenes.js';
import { restoreDrawings, seedDemo, type DemoDeps } from './demo-seed.js';

const NOW = new Date('2026-12-26T12:00:00Z');
const place = (id: string, parentId: string | null, name: string): PlaceRow =>
  ({
    id,
    code: id,
    parentId,
    level: parentId ? 2 : 1,
    name,
    nameLatin: name,
    lat: 41,
    lng: 29,
  }) as PlaceRow;
const PLACES = [
  place('p1', null, 'İstanbul'),
  place('p2', 'p1', 'Kadıköy'),
  place('p3', null, 'Bartın'),
  place('p4', 'p3', 'Amasra'),
];
const SELLERS = [
  { id: 'shop', sells: ['fashion', 'cosmetics', 'supermarket', 'secondHand'] },
  { id: 'person', sells: [] },
];

async function listingsOf(market: Market, maxPerCategory = 2) {
  const { dbs, catalog } = await seededCatalog();
  const config = getMarketConfig(market);
  const locale = config.defaultLocale as DemoLocale;
  const corpus = await loadBenchCorpus(
    dbs[market] as unknown as Database,
    { list: async () => PLACES },
    market,
    [locale],
  );
  const listings = createDemoListings({
    corpus,
    market,
    currency: config.currency,
    locale,
    sellers: SELLERS,
    now: NOW,
    seed: 1,
    maxPerCategory,
  });
  return { corpus, catalog, listings };
}

describe('byPrefix', () => {
  it('en uzun eşleşen önek; ad parçası eşleşme sayılmaz', () => {
    const table = [
      ['a', 1],
      ['a.b', 2],
    ] as const;
    expect(byPrefix(table, 'a.b.c')).toBe(2);
    expect(byPrefix(table, 'a.bc')).toBe(1);
    expect(byPrefix(table, 'ab')).toBeUndefined();
  });
});

describe('demoPrice', () => {
  it('yuvarlak tutar; emlakta alana göre; avroda küçülür', () => {
    expect(roundPrice(1_247_311)).toBe(1_250_000);
    expect(roundPrice(12.4)).toBe(12);
    const half = () => 0.5;
    const small = demoPrice('realEstate.housing.sale', 50, 'TRY', half);
    const large = demoPrice('realEstate.housing.sale', 200, 'TRY', half);
    expect(large).toBeGreaterThan(small * 3);
    expect(demoPrice('vehicles.cars', undefined, 'EUR', half)).toBeLessThan(
      demoPrice('vehicles.cars', undefined, 'TRY', half) / 40,
    );
  });
});

describe('priceLevel', () => {
  it('aynı seride benzer, yaşlandıkça ucuz; 0–1 arasında', () => {
    const half = () => 0.5;
    const clio = (age: number) => priceLevel({ group: 'renault clio', age }, half);
    expect(clio(3)).toBe(clio(3));
    expect(clio(1)).toBeGreaterThan(clio(6));
    expect(priceLevel({ group: 'fiat egea' }, half)).not.toBe(clio(0));
    for (const age of [0, 40]) {
      expect(clio(age)).toBeGreaterThanOrEqual(0);
      expect(clio(age)).toBeLessThanOrEqual(1);
    }
  });
});

describe('sceneSvg', () => {
  it('her çizim işlenebilir bir görseldir; görünümler farklıdır', async () => {
    for (const scene of SCENES) {
      const png = await sharp(Buffer.from(sceneSvg(scene, 'red')))
        .resize(400)
        .png()
        .toBuffer();
      expect((await sharp(png).stats()).entropy, scene).toBeGreaterThan(1);
    }
    expect(sceneSvg('car', 'red', 1)).not.toBe(sceneSvg('car', 'red', 0));
    const full = await processImage(
      await sharp(Buffer.from(sceneSvg('car', 'blue')))
        .png()
        .toBuffer(),
    );
    expect([full.width, full.height]).toEqual([1600, 1200]);
  }, 60_000);
});

describe.each(['TR', 'BG'] as const)('createDemoListings (%s)', (market) => {
  it('her yaprak kategoride kurallara uyan ilan üretir', async () => {
    const { corpus, catalog, listings } = await listingsOf(market);
    const byCategory = new Map(corpus.categories.map((c) => [c.id, c]));
    expect(new Set(listings.map((l) => l.categoryId)).size).toBe(corpus.categories.length);
    expect(new Set(listings.map((l) => l.id)).size).toBe(listings.length);
    const invalid: unknown[] = [];
    for (const listing of listings) {
      const category = byCategory.get(listing.categoryId)!;
      const checked = await catalog.validate(market, category.id, listing.attributes);
      if (!checked.ok) invalid.push([category.key, checked.issues]);
      expect(listing.title.length, listing.title).toBeLessThanOrEqual(100);
      expect(listing.title, category.key).not.toMatch(/undefined|NaN|\s{2}|^,|^other\b/);
      if (storeOnly(category.key)) {
        expect(listing.title).not.toMatch(/az kullanıldı|yeni gibi|малко използвано|като ново/);
      }
      expect(listing.priceMinor).toBeGreaterThan(0n);
      expect(listing.placeId === null).toBe(category.listingType === 'DIGITAL');
      if (storeOnly(category.key)) expect(listing.sellerId).toBe('shop');
      // Skin ilanı fotoğrafsızdır: kartında aşınma çubuğu durur (ADR-0150).
      if (!listing.attributes.skinExterior) expect(listing.photos.length).toBeGreaterThan(0);
    }
    expect(invalid).toEqual([]);
  });

  it('mağaza ürününün bedenleri vardır: stok toplamı ilanınkidir, başlıkta tek beden yazmaz', async () => {
    const { listings } = await listingsOf(market, 12);
    const optioned = listings.filter((l) => l.variants.length > 0);
    expect(optioned.length).toBeGreaterThan(0);
    for (const { variants, stock, sellerId, title, attributes } of optioned) {
      expect(sellerId).toBe('shop');
      expect(variants.reduce((sum, v) => sum + v.stock, 0)).toBe(stock);
      expect(new Set(variants.map((v) => `${v.size}|${v.color}`)).size).toBe(variants.length);
      if (variants[0]!.size) expect(title).not.toMatch(/\([^)]*\),/);
      const own = variants.find(
        (v) =>
          (!v.size || v.size === attributes.size) && (!v.color || v.color === attributes.color),
      );
      expect(own?.stock).toBeGreaterThan(1);
    }
    // Pahalı beden (ADR-0152) azınlıktadır ve ilanın fiyatından alınan bir beden hep vardır.
    const rows = optioned.map(demoVariantRows);
    expect(rows.every((each) => each.some(({ extraMinor }) => extraMinor === 0n))).toBe(true);
  });

  it('araç ilanı fotoğrafındaki araçtır; bir modelin çok ilanı vardır (fiyat göstergesi)', async () => {
    const { corpus, listings } = await listingsOf(market, 60);
    const cars = listings.filter((l) => l.categoryKey === 'vehicles.cars');
    const category = corpus.categories.find((c) => c.key === 'vehicles.cars')!;
    const models = new Map(demoModels(category).map((model) => [model.photo, model]));
    // Bütün araçlar kullanılmadan hiçbiri yinelenmez (bu katalogda marka listesi kısadır).
    expect(models.size).toBeGreaterThan(0);
    expect(new Set(cars.map((car) => car.subject)).size).toBe(models.size);
    for (const car of cars) {
      const model = models.get(car.subject!)!;
      expect(car.attributes, car.subject).toMatchObject(model.attributes);
      expect(car.attributes.year).toBeGreaterThanOrEqual(model.years[0]);
      expect(car.attributes.year).toBeLessThanOrEqual(model.years[1]);
      expect(car.title).toContain(String(car.attributes.year));
    }
    const bySeries = new Map<string, number>();
    for (const { attributes: a } of cars) {
      const series = `${String(a.brand)} ${String(a.series)}`;
      bySeries.set(series, (bySeries.get(series) ?? 0) + 1);
    }
    expect(Math.max(...bySeries.values())).toBeGreaterThanOrEqual(8);
  });

  it('aynı kategorideki ürünlerin adları sırayla değişir; hasarlı araç övülmez', async () => {
    const { listings } = await listingsOf(market, 3);
    const strollers = listings.filter((l) => l.categoryKey === 'fashion.kids.baby.strollers');
    const names = strollers.map((l) => l.title.split(',')[0]!.split(' ').slice(1).join(' '));
    expect(new Set(names).size).toBe(3);
    const damaged = listings.filter((l) => l.categoryKey === 'vehicles.damaged');
    expect(damaged).toHaveLength(3);
    for (const { title } of damaged) {
      expect(title).not.toMatch(/masrafsız|bakımları|обслужен|без забележки/);
    }
  });

  it('aynı tohum aynı ilanları üretir', async () => {
    const [a, b] = [await listingsOf(market, 1), await listingsOf(market, 1)];
    expect(a.listings).toEqual(b.listings);
  });
});

describe('demoOwnListings', () => {
  it('deneme hesabının araç ve ev ilanları kopyadır; kimliği ve satıcısı ayrıdır', async () => {
    const { listings } = await listingsOf('TR');
    const now = new Date('2027-01-01T09:00:00Z');
    const own = demoOwnListings(listings, 'owner', now);
    expect(own.map((l) => l.categoryKey)).toEqual([
      'vehicles.cars',
      'realEstate.housing.sale',
      'realEstate.housing.rent',
    ]);
    const ids = new Set(listings.map((l) => l.id));
    for (const listing of own) {
      expect(ids.has(listing.id)).toBe(false);
      expect(listing).toMatchObject({ sellerId: 'owner', publishedAt: now });
    }
    expect(demoOwnListings([], 'owner', now)).toEqual([]);
  });
});

describe('demoVariants', () => {
  const select = (key: string, values: readonly string[]) => ({
    key,
    type: 'SELECT',
    options: values.map((value) => ({ value })),
  });
  const category = {
    attributes: [
      select('size', ['xs', 's', 'm', 'l', 'xl', 'xxl']),
      select('color', ['black', 'white', 'red', 'other']),
    ],
  } as unknown as BenchCategory;

  it('ilanın bedeni ve komşuları; üçte bir üründe renkler de vardır', () => {
    const plain = demoVariants(category, { size: 'xxl', color: 'red' }, 1);
    expect(plain.map((v) => [v.size, v.color])).toEqual(
      ['s', 'm', 'l', 'xl', 'xxl'].map((size) => [size, '']),
    );
    const colored = demoVariants(category, { size: 'm', color: 'red' }, 3);
    expect(colored).toHaveLength(15);
    expect(new Set(colored.map((v) => v.color))).toEqual(new Set(['black', 'white', 'red']));
  });

  it('bedeni ve rengi olmayan kategoride seçenek yoktur', () => {
    expect(demoVariants({ ...category, attributes: [] }, {}, 0)).toEqual([]);
    expect(demoVariants(category, { color: 'black' }, 1)).toEqual([]);
  });
});

describe('demoModels', () => {
  /** Tam katalog, veritabanı olmadan: atalardan gelen alanlar ve ortak seçenek listeleri. */
  const full = new Map<string, readonly SeedAttribute[]>();
  const walk = (list: readonly SeedCategory[], inherited: readonly SeedAttribute[]) => {
    for (const { key, attributes = [], children = [] } of list) {
      const all = [...inherited, ...attributes];
      full.set(key, all);
      walk(children, all);
    }
  };
  walk(CATALOG, []);
  const categoryOf = (key: string) =>
    ({
      key,
      attributes: full.get(key)!.map((attribute) => {
        const source = attribute.optionsFrom
          ? full.get(attribute.optionsFrom)!.find((a) => a.key === attribute.key)
          : attribute;
        return { ...attribute, options: source?.options ?? [] };
      }),
    }) as unknown as BenchCategory;

  it('tablodaki her aracın markası, serisi ve seçenekleri katalogda vardır', () => {
    const counts = Object.fromEntries(
      [...full.keys()]
        .map((key) => [key, demoModels(categoryOf(key)).length] as const)
        .filter(([, n]) => n > 0),
    );
    expect(counts).toEqual({
      'vehicles.cars': 60,
      'vehicles.suv': 24,
      'vehicles.electric': 6,
      'vehicles.vans': 6,
      'vehicles.classic': 6,
      'vehicles.damaged': 6,
      'vehicles.rental': 6,
      'vehicles.motorcycles': 11,
    });
    const wanted = ['brand', 'series', 'body', 'color', 'fuel', 'gear', 'powerHp'];
    for (const key of ['vehicles.cars', 'vehicles.suv', 'vehicles.vans']) {
      for (const { photo, attributes } of demoModels(categoryOf(key))) {
        expect(Object.keys(attributes), photo).toEqual(expect.arrayContaining(wanted));
      }
    }
  });
});

describe('photoSubjects', () => {
  it('fiziksel her kategorinin fotoğraf konusu vardır', async () => {
    const { listings } = await listingsOf('TR');
    const missing = listings
      .map((listing) => listing.categoryKey)
      .filter((key) => !key.startsWith('digital') && photoSubjects(key).length === 0);
    expect([...new Set(missing)]).toEqual([]);
  });
});

describe('restoreDrawings', () => {
  const drawing = { scene: SCENES[0]!, color: 'blue' as const, view: 0 };
  const database = (photos: { id: string; publicKey: string }[]) => {
    const db = {
      listing: { findMany: vi.fn().mockResolvedValue([{ id: 'a', photos }]) },
      listingPhoto: {
        deleteMany: vi.fn().mockResolvedValue({}),
        createMany: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn((steps: Promise<unknown>[]) => Promise.all(steps)),
    };
    return { db, typed: db as unknown as Database };
  };

  it('konusu kalmayan ilanın eski fotoğrafı silinir, çizimi yazılır; ikinci kez değişmez', async () => {
    const storage = new MemoryStorage();
    const first = database([{ id: 'old', publicKey: 'TR/a/old' }]);
    const listings = [{ id: 'a', photos: [drawing] }];
    expect(await restoreDrawings(first.typed, storage, 'TR', listings)).toBe(1);
    expect(first.db.listingPhoto.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['old'] } },
    });
    const [row] = first.db.listingPhoto.createMany.mock.calls[0]![0].data;
    expect(row).toMatchObject({ listingId: 'a', sortOrder: 0, status: 'READY' });
    expect([...storage.objects.keys()].every((key) => key.includes(row.publicKey))).toBe(true);

    const again = database([row]);
    expect(await restoreDrawings(again.typed, storage, 'TR', listings)).toBe(0);
    expect(again.db.listingPhoto.deleteMany).not.toHaveBeenCalled();
  });
});

describe('seedDemo', () => {
  it('deneme kapalıyken ve geçersiz girişte hiçbir şey yazmaz', async () => {
    const { databases } = await seededCatalog();
    const storage = new MemoryStorage();
    const deps = { databases, storage } as unknown as DemoDeps;
    const options = { market: 'TR', domain: '', login: 'deneme', password: 'x', now: NOW } as const;
    await expect(seedDemo(deps, options)).rejects.toThrow(/TRIAL_LOGIN_DOMAIN/);
    await expect(
      seedDemo(deps, { ...options, domain: 'argus.test', login: 'A B' }),
    ).rejects.toThrow(/--login/);
    expect(storage.objects.size).toBe(0);
  });
});
