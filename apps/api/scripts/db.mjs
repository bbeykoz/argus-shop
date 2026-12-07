// Market başına veritabanı yönetimi (ADR-0005). Her `DATABASE_URL_<MARKET>` için çalışır.
//
//   node scripts/db.mjs deploy   → eksikse veritabanını oluşturur, migration'ları uygular
//   node scripts/db.mjs migrate  → (yerel) yeni migration'ı varsayılan markette üretir,
//                                   sonra diğer marketlere uygular. Ek argümanlar prisma'ya gider
//                                   (ör. --name kullanici_profili)
//   node scripts/db.mjs status   → her veritabanının migration durumu
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';

const rootEnv = resolve(import.meta.dirname, '../../../.env');
const hasDbEnv = () => Object.keys(process.env).some((k) => /^DATABASE_URL_[A-Z]{2}$/.test(k));
if (!hasDbEnv() && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const targets = Object.entries(process.env)
  .filter(([key, value]) => /^DATABASE_URL_[A-Z]{2}$/.test(key) && value)
  .map(([key, url]) => ({ market: key.slice(-2), url }));
if (targets.length === 0) {
  console.error(
    'DATABASE_URL_<MARKET> değişkeni bulunamadı (ör. DATABASE_URL_TR, DATABASE_URL_BG).',
  );
  process.exit(1);
}
const defaultMarket = process.env.DEFAULT_MARKET ?? 'TR';
targets.sort((a, b) => (a.market === defaultMarket ? -1 : b.market === defaultMarket ? 1 : 0));

/** Veritabanı yoksa oluşturur (yerel/CI). Üretimde yetki yoksa açık bir hata verir. */
async function ensureDatabase(url) {
  const target = new URL(url);
  const name = decodeURIComponent(target.pathname.slice(1));
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(name)) throw new Error(`Geçersiz veritabanı adı: ${name}`);
  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.href });
  await client.connect();
  try {
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    if (rowCount === 0) {
      await client.query(`CREATE DATABASE "${name}"`);
      console.log(`• ${name} oluşturuldu`);
    }
  } finally {
    await client.end();
  }
}

function prisma(args, url) {
  const result = spawnSync('pnpm', ['exec', 'prisma', ...args], {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const [command, ...rest] = process.argv.slice(2);
switch (command) {
  case 'deploy':
    for (const { market, url } of targets) {
      console.log(`\n=== ${market}: migrate deploy ===`);
      await ensureDatabase(url);
      prisma(['migrate', 'deploy'], url);
    }
    break;
  case 'migrate': {
    const [first, ...others] = targets;
    console.log(`\n=== ${first.market}: migrate dev ===`);
    await ensureDatabase(first.url);
    prisma(['migrate', 'dev', ...rest], first.url);
    for (const { market, url } of others) {
      console.log(`\n=== ${market}: migrate deploy ===`);
      await ensureDatabase(url);
      prisma(['migrate', 'deploy'], url);
    }
    break;
  }
  case 'status':
    for (const { market, url } of targets) {
      console.log(`\n=== ${market}: migrate status ===`);
      prisma(['migrate', 'status'], url);
    }
    break;
  default:
    console.error('Kullanım: node scripts/db.mjs <deploy|migrate|status> [prisma argümanları]');
    process.exit(1);
}
