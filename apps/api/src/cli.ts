import { MARKETS, isMarket, type Market } from '@argus/types';
import { type DynamicModule, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AuditService } from './audit/audit.service.js';
import { AUDIT_ACTIONS } from './auth/auth.types.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { CatalogSeeder } from './catalog/seed/catalog.seeder.js';
import { ConfigModule } from './config/config.module.js';
import { parseEnv, type Env } from './config/env.js';
import { normalizeEmail } from './crypto/normalize.js';
import { PriceDropService } from './favorites/price-drops.service.js';
import { PiiCrypto } from './crypto/pii-crypto.service.js';
import { dbReport, formatReport, resetStatements } from './infra/db-report.js';
import { DatabaseRouter } from './infra/database-router.js';
import { InfraModule } from './infra/infra.module.js';
import { LegalSeeder } from './legal/legal-seed.js';
import { ModerationRulesService } from './moderation/moderation-rules.service.js';
import { ModerationModule } from './moderation/moderation.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { RealtimeModule } from './realtime/realtime.module.js';
import { PlacesModule } from './places/places.module.js';
import { PlacesService } from './places/places.service.js';
import { SavedSearchDigestService } from './saved-searches/saved-search-digest.service.js';
import { SearchIndexer } from './search/search-indexer.service.js';
import { SearchModule } from './search/search.module.js';
import { STAFF_ROLES, type StaffRole } from './staff/staff.guard.js';

/**
 * Yönetim komutları (HTTP yok). Örnekler:
 *   node dist/cli.js seed [--market TR]   (katalog, adres birimleri, moderasyon kuralları, yasal metinler)
 *   node dist/cli.js seed-catalog [--market TR]
 *   node dist/cli.js seed-moderation [--market TR]
 *   node dist/cli.js seed-places [--market BG]
 *   node dist/cli.js seed-legal [--market BG]   (taslak yasal metinler; yayımlanmış türe dokunmaz)
 *   node dist/cli.js grant-role --email a@b.c --role CATALOG_ADMIN --markets TR,BG
 *   node dist/cli.js revoke-roles --email a@b.c
 *   node dist/cli.js price-drops [--market TR]     (fiyat düşüşü özetini hemen gönderir)
 *   node dist/cli.js saved-searches [--market TR]  (kayıtlı arama özetini hemen gönderir)
 *   node dist/cli.js search-reindex [--market TR]  (arama dizinini yeniden kurar, ADR-0019)
 *   node dist/cli.js db-stats-reset [--market TR]  (sorgu istatistiklerini sıfırlar, ADR-0077)
 *   node dist/cli.js db-report [--market TR] [--top 25] [--min-rows 10000]  (sorgu analizi)
 * Kullanıcı marketi e-postanın kayıtlı olduğu veritabanından bulunur.
 */
/* v8 ignore start -- yalnızca main() kullanır. */
@Module({})
class CliModule {
  static forRoot(env: Env): DynamicModule {
    return {
      module: CliModule,
      imports: [
        ConfigModule.forRoot(env),
        InfraModule,
        CatalogModule,
        PlacesModule,
        ModerationModule,
        SearchModule,
        // Özet komutları bildirim üretir; CLI'da Socket.IO sunucusu yok, canlı yayın atlanır.
        RealtimeModule,
        NotificationsModule,
      ],
      providers: [PriceDropService, SavedSearchDigestService, LegalSeeder],
    };
  }
}
/* v8 ignore stop */

export function parseArgs(argv: readonly string[]): Record<string, string> {
  const args: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const name = argv[i];
    if (name?.startsWith('--')) {
      args[name.slice(2)] = argv[i + 1] ?? '';
      i += 1;
    }
  }
  return args;
}

function markets(value: string | undefined): Market[] {
  if (!value) return [...MARKETS];
  const list = value.split(',').map((m) => m.trim().toUpperCase());
  if (!list.every(isMarket)) throw new Error(`Geçersiz market: ${value}`);
  return list as Market[];
}

export interface CliDeps {
  readonly seeder: Pick<CatalogSeeder, 'seed'>;
  readonly places: Pick<PlacesService, 'import'>;
  readonly moderation: Pick<ModerationRulesService, 'seed'>;
  readonly legal: Pick<LegalSeeder, 'seed'>;
  readonly priceDrops: Pick<PriceDropService, 'digest'>;
  readonly savedSearches: Pick<SavedSearchDigestService, 'digest'>;
  readonly search: Pick<SearchIndexer, 'reindex'>;
  readonly databases: Pick<DatabaseRouter, 'db'>;
  readonly pii: Pick<PiiCrypto, 'hash'>;
  readonly audit: Pick<AuditService, 'record'>;
  readonly log: (line: string) => void;
  readonly warn: (line: string) => void;
}

/** Komutu çalıştırır; hatalı kullanımda hata fırlatır. */
export async function runCommand(
  command: string | undefined,
  args: Record<string, string>,
  deps: CliDeps,
): Promise<void> {
  const seeds = ['seed', 'seed-catalog', 'seed-places', 'seed-moderation', 'seed-legal'];
  if (command !== undefined && seeds.includes(command)) {
    for (const market of markets(args.market)) {
      if (command === 'seed' || command === 'seed-catalog') {
        const result = await deps.seeder.seed(market);
        deps.log(
          `${market}: +${result.categories} kategori, +${result.attributes} alan, +${result.options} seçenek`,
        );
      }
      if (command === 'seed' || command === 'seed-places') {
        const result = await deps.places.import(market);
        deps.log(`${market}: +${result.created} adres birimi (toplam ${result.total})`);
      }
      if (command === 'seed' || command === 'seed-moderation') {
        const created = await deps.moderation.seed(market);
        deps.log(`${market}: +${created} moderasyon kuralı`);
      }
      if (command === 'seed' || command === 'seed-legal') {
        const written = await deps.legal.seed(market);
        deps.log(`${market}: +${written} yasal metin`);
      }
    }
    return;
  }
  if (command === 'price-drops') {
    for (const market of markets(args.market)) {
      deps.log(`${market}: ${await deps.priceDrops.digest(market)} fiyat düşüşü e-postası`);
    }
    return;
  }
  if (command === 'saved-searches') {
    for (const market of markets(args.market)) {
      deps.log(`${market}: ${await deps.savedSearches.digest(market)} kayıtlı arama e-postası`);
    }
    return;
  }
  if (command === 'search-reindex') {
    for (const market of markets(args.market)) {
      const written = await deps.search.reindex(market);
      if (written === null) throw new Error(`${market}: başka bir süreç dizini yeniden kuruyor.`);
      deps.log(`${market}: arama dizini yeniden kuruldu (${written} ilan)`);
    }
    return;
  }
  if (command === 'db-stats-reset') {
    for (const market of markets(args.market)) {
      const reset = await resetStatements(deps.databases.db(market));
      deps.log(
        `${market}: ${reset ? 'sorgu istatistikleri sıfırlandı' : 'pg_stat_statements yok'}`,
      );
    }
    return;
  }
  if (command === 'db-report') {
    const top = Number(args.top ?? 25);
    const minRows = Number(args['min-rows'] ?? 10_000);
    if (!Number.isInteger(top) || !Number.isInteger(minRows) || top < 1 || minRows < 0) {
      throw new Error('--top ve --min-rows tam sayı olmalı');
    }
    for (const market of markets(args.market)) {
      deps.log(formatReport(market, await dbReport(deps.databases.db(market), { top, minRows })));
    }
    return;
  }
  if (command === 'grant-role' || command === 'revoke-roles') {
    const email = normalizeEmail(args.email ?? '');
    const role = args.role as StaffRole;
    if (command === 'grant-role' && !STAFF_ROLES.includes(role)) {
      throw new Error(`Geçersiz rol: ${args.role ?? ''}`);
    }
    const granted = command === 'grant-role' ? markets(args.markets) : [];
    for (const market of MARKETS) {
      const db = deps.databases.db(market);
      const user = await db.user.findUnique({
        where: { emailHash: deps.pii.hash(market, 'email', email) },
      });
      if (!user || user.status !== 'ACTIVE') continue;
      const roles: StaffRole[] =
        command === 'grant-role' ? [...new Set([...user.staffRoles, role])] : [];
      const staffMarkets: Market[] =
        command === 'grant-role' ? [...new Set([...user.staffMarkets, ...granted])] : [];
      await db.$transaction(async (tx) => {
        await tx.user.update({ where: { id: user.id }, data: { staffRoles: roles, staffMarkets } });
        await deps.audit.record(tx, market, {
          action: AUDIT_ACTIONS.staffRoleGranted,
          targetId: user.id,
          metadata: { roles, markets: staffMarkets, via: 'cli' },
        });
      });
      deps.log(`${market}: roller [${roles.join(', ')}], marketler [${staffMarkets.join(', ')}]`);
      if (user.totpEnabledAt === null && roles.length > 0) {
        deps.warn('Uyarı: kullanıcının 2FA kapalı; yönetim uçları 2FA ile giriş ister.');
      }
      return;
    }
    throw new Error('Etkin kullanıcı bulunamadı.');
  }
  throw new Error(
    `Bilinmeyen komut: ${command ?? ''} (${[...seeds, 'price-drops', 'saved-searches', 'search-reindex', 'db-stats-reset', 'db-report', 'grant-role', 'revoke-roles'].join(' | ')})`,
  );
}

/* v8 ignore start -- süreç girişi: Nest bağlamını kurar, işi runCommand yapar. */
async function main(): Promise<void> {
  const [command, ...rest] = process.argv.slice(2);
  const env = parseEnv({ ...process.env, JOBS_WORKER_ENABLED: 'false' });
  const app = await NestFactory.createApplicationContext(CliModule.forRoot(env), {
    logger: ['error', 'warn'],
  });
  try {
    await runCommand(command, parseArgs(rest), {
      seeder: app.get(CatalogSeeder),
      places: app.get(PlacesService),
      moderation: app.get(ModerationRulesService),
      legal: app.get(LegalSeeder),
      priceDrops: app.get(PriceDropService),
      savedSearches: app.get(SavedSearchDigestService),
      search: app.get(SearchIndexer),
      databases: app.get(DatabaseRouter),
      pii: app.get(PiiCrypto),
      audit: app.get(AuditService),
      log: (line) => console.log(line),
      warn: (line) => console.warn(line),
    });
  } finally {
    await app.close();
  }
}

if (process.argv[1]?.endsWith('cli.js')) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
/* v8 ignore stop */
