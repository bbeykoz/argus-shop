import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { INT_DATABASES } from './env.js';

/** Test veritabanlarını oluşturur ve migration'ları uygular (scripts/db.mjs ile aynı yol). */
export default function setup(): void {
  const result = spawnSync('node', ['scripts/db.mjs', 'deploy'], {
    cwd: resolve(import.meta.dirname, '../..'),
    env: { ...process.env, ...INT_DATABASES, DEFAULT_MARKET: 'TR' },
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error(
      `Test veritabanları hazırlanamadı. Postgres çalışıyor mu? (pnpm infra:up)\n${result.stdout}\n${result.stderr}`,
    );
  }
}
