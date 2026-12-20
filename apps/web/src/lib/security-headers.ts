import {
  contentSecurityPolicy,
  cspHeaderName,
  newNonce,
  STRICT_TRANSPORT_SECURITY,
  withWebSocket,
} from '@argus/bff';
import type { ServerEnv } from '../env';

/** İsteğe eklenen nonce başlığı: Next.js kendi betiklerine bunu ekler (ADR-0080). */
export const NONCE_HEADER = 'x-nonce';

export interface SecurityHeaders {
  readonly nonce: string;
  /** Next.js'in nonce'u okuması için istek başlıkları. */
  readonly request: Readonly<Record<string, string>>;
  /** Yanıta eklenecek başlıklar. */
  readonly response: Readonly<Record<string, string>>;
}

/**
 * Sayfa isteğinin güvenlik başlıkları. Kökenler yapılandırmadan gelir: fotoğraf CDN'i ve
 * imzalı depolama adresleri, gerçek zamanlı kanal, harita stili, ödeme kuruluşu ve reklam ağı.
 */
export function securityHeaders(env: ServerEnv, nonce = newNonce()): SecurityHeaders {
  const policy = contentSecurityPolicy({
    nonce,
    development: env.development,
    https: env.cookieSecure,
    ads: env.adNetwork.kind === 'adsense',
    sources: {
      images: [env.mediaOrigin, env.csp.storageOrigin],
      connect: [...withWebSocket(env.realtimeUrl), env.mapStyleUrl],
      forms: env.csp.paymentOrigins,
    },
    reportUri: env.csp.reportUri,
  });
  return {
    nonce,
    // Next.js nonce'u istekteki `Content-Security-Policy` başlığından okur (rapor modunda da).
    request: { [NONCE_HEADER]: nonce, 'content-security-policy': policy },
    response: {
      [cspHeaderName(env.csp.reportOnly)]: policy,
      ...(env.cookieSecure ? { 'Strict-Transport-Security': STRICT_TRANSPORT_SECURITY } : {}),
    },
  };
}
