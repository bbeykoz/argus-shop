// Sentry, diğer modüllerden önce yüklenmelidir (main.ts ilk import).
import * as Sentry from '@sentry/nestjs';
import { loadLocalEnvFile } from './config/load-env-file.js';

loadLocalEnvFile();

const dsn = process.env.SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? 'development',
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0),
    // KVKK/GDPR: kullanıcı, çerez, başlık, gövde ve sorgu parametresi gibi kişisel verileri
    // Sentry'ye gönderme (SDK varsayılanı hepsini toplar).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
  });
}
