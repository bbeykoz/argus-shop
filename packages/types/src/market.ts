import { z } from 'zod';

/**
 * Argus'un çalıştığı pazarlar. Her kullanıcı, ilan, sipariş ve ödeme bir `market` taşır.
 * Bkz. CLAUDE.md Bölüm 6.1.
 */
export const MARKETS = ['TR', 'BG'] as const;
export type Market = (typeof MARKETS)[number];
export const marketSchema = z.enum(MARKETS);

export function isMarket(value: unknown): value is Market {
  return marketSchema.safeParse(value).success;
}

/** ISO 4217 para birimleri. Market → para birimi eşlemesi yapılandırmadan okunur. */
export const CURRENCIES = ['TRY', 'EUR'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const currencySchema = z.enum(CURRENCIES);
