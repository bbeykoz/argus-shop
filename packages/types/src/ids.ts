import { MARKETS, type Market } from './market.js';

/**
 * Dışarıya açılan kimlikler marketi taşır: `tr_<uuid>`, `bg_<uuid>`. Her market ayrı veritabanında
 * yaşadığı için (ADR-0005) kimlik, hangi veritabanına gidileceğini kendisi söyler.
 */
export type PublicId = `${Lowercase<Market>}_${string}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function encodeId(market: Market, uuid: string): PublicId {
  const normalized = uuid.toLowerCase();
  if (!UUID.test(normalized)) throw new RangeError('Geçersiz UUID');
  return `${market.toLowerCase() as Lowercase<Market>}_${normalized}`;
}

export interface DecodedId {
  readonly market: Market;
  readonly uuid: string;
}

/** Geçersiz biçimde `undefined` döner; çağıran 404 olarak ele alır (kimlik var mı bilgisi sızmaz). */
export function decodeId(id: string): DecodedId | undefined {
  const separator = id.indexOf('_');
  if (separator !== 2) return undefined;
  const market = id.slice(0, 2).toUpperCase() as Market;
  const uuid = id.slice(3);
  if (!MARKETS.includes(market) || !UUID.test(uuid)) return undefined;
  return { market, uuid };
}
