import { AuditService } from '../src/audit/audit.service.js';
import { CatalogService } from '../src/catalog/catalog.service.js';
import { CATALOG, type SeedCategory, type SeedOption } from '../src/catalog/seed/catalog.data.js';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { PiiCrypto } from '../src/crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../src/infra/database-router.js';
import { testEnv } from '../src/test-env.js';
import { memoryRouter } from './memory-db.js';

const TEST_SERIES: Readonly<Record<string, readonly string[]>> = {
  renault: ['clio', 'megane', 'captur'],
  fiat: ['egea', 'doblo', 'punto'],
  volkswagen: ['golf', 'passat', 'polo'],
  toyota: ['corolla', 'yaris', 'c-hr'],
  ford: ['focus', 'fiesta', 'kuga'],
  dacia: ['duster', 'sandero', 'logan'],
  bmw: ['3-series', '5-series', 'x3'],
  other: ['other'],
};

/**
 * Başlangıç kataloğu, araç listesi kısaltılmış (7 marka, üçer seri, seride en çok üç model):
 * bellek içi veritabanı 12 bin seçenekte yavaştır. Tam liste entegrasyon testinde yüklenir.
 */
export function testCatalog(): readonly SeedCategory[] {
  const series = new Set(
    Object.entries(TEST_SERIES).flatMap(([brand, list]) => list.map((s) => `${brand}-${s}`)),
  );
  const models = new Map<string, number>();
  const keep: Readonly<Record<string, (option: SeedOption) => boolean>> = {
    brand: (option) => option.value in TEST_SERIES,
    series: (option) => series.has(option.value),
    model: (option) => {
      if (!series.has(option.parent!)) return false;
      models.set(option.parent!, (models.get(option.parent!) ?? 0) + 1);
      return models.get(option.parent!)! <= 3;
    },
  };
  return CATALOG.map((root) =>
    root.key !== 'vehicles'
      ? root
      : {
          ...root,
          children: root.children!.map((child) =>
            child.key !== 'vehicles.cars'
              ? child
              : {
                  ...child,
                  attributes: child.attributes!.map((a) =>
                    keep[a.key] ? { ...a, options: a.options!.filter(keep[a.key]!) } : a,
                  ),
                },
          ),
        },
  );
}

async function seedInto(tree: readonly SeedCategory[]) {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const audit = new AuditService(new PiiCrypto(testEnv()));
  const seeder = new CatalogSeeder(databases, new CatalogService(databases), audit);
  return {
    dbs,
    seeded: { TR: await seeder.seed('TR', tree), BG: await seeder.seed('BG', tree) },
  };
}

/** Varsayılan kataloğun tohumlanmış hâli: dosya başına bir kez kurulur, her test kopyasını alır. */
let snapshot: ReturnType<typeof seedInto> | undefined;

/** Bellek içi iki market veritabanı, tohumlanmış katalog ve servisler (birim testleri). */
export async function seededCatalog(tree?: readonly SeedCategory[]) {
  const source = await (tree ? seedInto(tree) : (snapshot ??= seedInto(testCatalog())));
  const { dbs, router } = memoryRouter();
  for (const market of ['TR', 'BG'] as const) dbs[market].copyFrom(source.dbs[market]);
  const databases = router as unknown as DatabaseRouter;
  const catalog = new CatalogService(databases);
  const audit = new AuditService(new PiiCrypto(testEnv()));
  const seeder = new CatalogSeeder(databases, catalog, audit);
  return { dbs, databases, catalog, audit, seeder, seeded: source.seeded };
}
