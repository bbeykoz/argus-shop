import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

// Yerelde kök .env dosyasını yükle (Prisma 7 .env'i kendisi okumaz).
const rootEnv = resolve(import.meta.dirname, '../../.env');
if (!process.env.DATABASE_URL && existsSync(rootEnv)) process.loadEnvFile(rootEnv);

// Market başına ayrı veritabanı var (ADR-0005). Migration komutlarını doğrudan değil
// `pnpm db:deploy` / `pnpm db:migrate` (scripts/db.mjs) ile çalıştırın: betik her market için
// DATABASE_URL'i ayarlar. Doğrudan çalıştırılırsa varsayılan olarak TR veritabanı kullanılır.
process.env.DATABASE_URL ??= process.env.DATABASE_URL_TR;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    // `prisma generate` veritabanına bağlanmaz; CI'da URL olmadan da çalışabilmesi için yer tutucu.
    url: process.env.DATABASE_URL ?? 'postgresql://unset:unset@localhost:5432/unset',
  },
});
