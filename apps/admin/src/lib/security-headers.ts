import {
  contentSecurityPolicy,
  cspHeaderName,
  newNonce,
  STRICT_TRANSPORT_SECURITY,
} from '@argus/bff';
import type { ServerEnv } from '../env';

/**
 * Panel sayfalarının güvenlik başlıkları (ADR-0080). Web'den sıkı: reklam ağı, harita ve gerçek
 * zamanlı kanal yok; yalnızca görsel kökenleri yapılandırmadan.
 */
export function securityHeaders(env: ServerEnv, nonce = newNonce()) {
  const policy = contentSecurityPolicy({
    nonce,
    development: env.development,
    https: env.cookieSecure,
    ads: false,
    sources: { images: env.imageOrigins },
    reportUri: env.csp.reportUri,
  });
  return {
    request: { 'x-nonce': nonce, 'content-security-policy': policy } as Record<string, string>,
    response: {
      [cspHeaderName(env.csp.reportOnly)]: policy,
      ...(env.cookieSecure ? { 'Strict-Transport-Security': STRICT_TRANSPORT_SECURITY } : {}),
    } as Record<string, string>,
  };
}
