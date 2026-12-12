import { createHmac, timingSafeEqual } from 'node:crypto';
import { AD_SLOTS, type AdSlot } from '@argus/config';
import { MARKETS, type Market } from '@argus/types';

/** Gösterim ve tıklama jetonunun ömrü: sayfa açık kaldığı sürece makul bir pencere. */
export const AD_TOKEN_SECONDS = 24 * 60 * 60;

export interface AdTokenPayload {
  readonly market: Market;
  readonly campaignId: string;
  readonly creativeId: string;
  readonly slot: AdSlot;
  /** Bitiş (Unix saniye). */
  readonly expires: number;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const TOKEN = /^[A-Za-z0-9_-]{20,400}\.[A-Za-z0-9_-]{43}$/;

const mac = (secret: string, body: string) =>
  createHmac('sha256', secret).update(`ad.v1.${body}`).digest('base64url');

/**
 * Reklam jetonu (ADR-0059): seçilen görselin kimliği, yeri ve marketi; HMAC ile imzalı. İstemci
 * yalnızca bu jetonla gösterim ve tıklama bildirir, hedef adres sunucudan okunur (açık
 * yönlendirme yok).
 */
export function signAdToken(secret: string, payload: AdTokenPayload): string {
  const body = Buffer.from(
    JSON.stringify([
      payload.market,
      payload.campaignId,
      payload.creativeId,
      payload.slot,
      payload.expires,
    ]),
  ).toString('base64url');
  return `${body}.${mac(secret, body)}`;
}

export function verifyAdToken(
  secret: string,
  token: unknown,
  now = Date.now(),
): AdTokenPayload | null {
  if (typeof token !== 'string' || !TOKEN.test(token)) return null;
  const [body, signature] = token.split('.') as [string, string];
  const expected = Buffer.from(mac(secret, body));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length !== 5) return null;
  const [market, campaignId, creativeId, slot, expires] = parsed as unknown[];
  if (
    !MARKETS.includes(market as Market) ||
    typeof campaignId !== 'string' ||
    !UUID.test(campaignId) ||
    typeof creativeId !== 'string' ||
    !UUID.test(creativeId) ||
    !AD_SLOTS.includes(slot as AdSlot) ||
    typeof expires !== 'number' ||
    !Number.isInteger(expires) ||
    expires * 1000 < now
  ) {
    return null;
  }
  return { market: market as Market, campaignId, creativeId, slot: slot as AdSlot, expires };
}
