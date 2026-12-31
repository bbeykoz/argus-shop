import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
  // Başka kökenden açılan pencereyle bağ koparılır; kaynaklar yalnızca aynı siteye (ADR-0080).
  // CSP ve HSTS istek başına `proxy.ts` içinde (nonce ve ortam değişkenleri çalışma anında).
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Resource-Policy', value: 'same-site' },
];

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  reactStrictMode: true,
  // Monorepo kökü: standalone çıktısı workspace paketlerini de içersin.
  outputFileTracingRoot: new URL('../../', import.meta.url).pathname,
  // Paylaşım görselinin yazı tipi çalışma anında okunur (ADR-0135).
  outputFileTracingIncludes: { '/share/**': ['./assets/fonts/*.ttf'] },
  turbopack: {
    root: new URL('../../', import.meta.url).pathname,
    rules: {
      '*.css': { loaders: ['@tailwindcss/turbopack'], as: '*.css' },
    },
  },
  experimental: {
    // Belge yükleme (en fazla 10 MB, ADR-0007) Server Action üzerinden gider; çok parçalı
    // gövdenin payıyla birlikte sınır. Proxy de gövdeyi aynı sınıra kadar tamponlar.
    serverActions: { bodySizeLimit: '11mb' },
    proxyClientMaxBodySize: '11mb',
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // Paylaşım görselini sosyal ağ ve sohbet uygulamaları kendi sayfasında gösterir (ADR-0135).
      {
        source: '/share/:path*',
        headers: [{ key: 'Cross-Origin-Resource-Policy', value: 'cross-origin' }],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
