import { AuditService } from '../src/audit/audit.service.js';
import { CatalogService } from '../src/catalog/catalog.service.js';
import type { SeedCategory } from '../src/catalog/seed/catalog.data.js';
import { CatalogSeeder } from '../src/catalog/seed/catalog.seeder.js';
import { PiiCrypto } from '../src/crypto/pii-crypto.service.js';
import type { DatabaseRouter } from '../src/infra/database-router.js';
import { testEnv } from '../src/test-env.js';
import { memoryRouter } from './memory-db.js';

/** Bellek içi iki market veritabanı, tohumlanmış katalog ve servisler (birim testleri). */
export async function seededCatalog(tree?: readonly SeedCategory[]) {
  const { dbs, router } = memoryRouter();
  const databases = router as unknown as DatabaseRouter;
  const catalog = new CatalogService(databases);
  const audit = new AuditService(new PiiCrypto(testEnv()));
  const seeder = new CatalogSeeder(databases, catalog, audit);
  const seeded = { TR: await seeder.seed('TR', tree), BG: await seeder.seed('BG', tree) };
  return { dbs, databases, catalog, audit, seeder, seeded };
}
