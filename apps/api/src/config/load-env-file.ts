import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Yerel geliştirmede kök dizindeki `.env` dosyasını yükler. Üretimde ve konteynerde değişkenler
 * doğrudan ortamdan gelir; dosya yoksa hiçbir şey yapılmaz. Mevcut ortam değişkenleri ezilmez.
 */
export function loadLocalEnvFile(): void {
  if (process.env.NODE_ENV === 'production') return;
  const candidates = [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')];
  const file = candidates.find((path) => existsSync(path));
  if (file) process.loadEnvFile(file);
}
