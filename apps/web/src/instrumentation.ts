import * as Sentry from '@sentry/nextjs';

/** Sunucu açılışı: market ayarı eşitlemesi (ADR-0064) ve Sentry (DSN yoksa kapalı). */
export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { startMarketSettingsSync } = await import('./server/market-settings');
    await startMarketSettingsSync();
  }
  const dsn = process.env.SENTRY_DSN;
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? 'development',
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0),
    // KVKK/GDPR: kişisel veri toplama kapalı.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
  });
}

export const onRequestError = Sentry.captureRequestError;
