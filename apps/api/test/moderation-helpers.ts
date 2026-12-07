import { vi } from 'vitest';
import type { AuditService } from '../src/audit/audit.service.js';
import type { CatalogService } from '../src/catalog/catalog.service.js';
import type { Env } from '../src/config/env.js';
import type { DatabaseRouter } from '../src/infra/database-router.js';
import type { DuplicatePhotoFinder } from '../src/listings/duplicate-photos.js';
import { ListingModeration } from '../src/listings/listing-moderation.service.js';
import { PhotoProcessor } from '../src/listings/photo-processor.service.js';
import { ModerationRulesService } from '../src/moderation/moderation-rules.service.js';
import type { OcrService } from '../src/moderation/ocr.service.js';
import type { SeedRule } from '../src/moderation/seed/rules.js';
import type { StorageService } from '../src/storage/storage.service.js';

/** Birim testleri için küçük, öngörülebilir kural listesi. */
export const TEST_RULES: readonly SeedRule[] = [
  { term: 'kokain', locale: null, reason: 'DRUGS', action: 'BLOCK' },
  { term: 'tabanca', locale: 'tr', reason: 'WEAPONS', action: 'REVIEW' },
  { term: 'replika', locale: 'tr', reason: 'COUNTERFEIT', action: 'REVIEW' },
];

/** OCR taklidi: `text` yazısını "okur" (null: kapalı). Test sırasında değiştirilebilir. */
export function fakeOcr(initial: string | null = null) {
  const ocr = {
    text: initial,
    get enabled() {
      return ocr.text !== null;
    },
    read: vi.fn(async () => ocr.text),
  };
  return ocr;
}

/** Kopya fotoğraf bulucu taklidi (gerçeği `$queryRaw` ister; entegrasyon testinde). */
export function fakeDuplicates(found: string[] = []) {
  return { find: vi.fn(async () => found) };
}

/** Kural servisi, ilan moderasyonu ve fotoğraf işleyicisi (bellek içi veritabanıyla). */
export async function moderationParts(
  databases: DatabaseRouter,
  catalog: CatalogService,
  audit: AuditService,
  env: Env,
  storage: StorageService,
  options: {
    readonly rules?: readonly SeedRule[];
    readonly ocr?: ReturnType<typeof fakeOcr>;
    readonly duplicates?: ReturnType<typeof fakeDuplicates>;
  } = {},
) {
  const rules = new ModerationRulesService(databases, audit);
  for (const market of ['TR', 'BG'] as const) await rules.seed(market, options.rules ?? TEST_RULES);
  const moderation = new ListingModeration(rules, catalog, env);
  const ocr = options.ocr ?? fakeOcr();
  const duplicates = options.duplicates ?? fakeDuplicates();
  const processor = new PhotoProcessor(
    databases,
    storage,
    ocr as unknown as OcrService,
    rules,
    duplicates as unknown as DuplicatePhotoFinder,
    moderation,
  );
  return { rules, moderation, ocr, duplicates, processor };
}
