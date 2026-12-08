import { z } from 'zod';
import { currencySchema, type Currency } from './market.js';

/**
 * Para tutarı. Tutar her zaman en küçük birimde (kuruş/cent) tam sayıdır; ondalıklı sayı asla
 * kullanılmaz (CLAUDE.md Bölüm 6.1). `number` güvenli tam sayı aralığı (±9 katrilyon kuruş)
 * pazaryeri tutarları için yeterlidir; veritabanında BIGINT olarak saklanır.
 */
export interface Money {
  readonly amountMinor: number;
  readonly currency: Currency;
}

export const moneySchema = z.object({
  amountMinor: z.number().int().refine(Number.isSafeInteger, 'amountMinor güvenli tam sayı olmalı'),
  currency: currencySchema,
});

/** TRY ve EUR için alt birim basamağı. Yeni para birimi eklenirse burada tanımlanmalı. */
export const MINOR_UNIT_DIGITS = { TRY: 2, EUR: 2 } as const satisfies Record<Currency, number>;

export function money(amountMinor: number, currency: Currency): Money {
  return moneySchema.parse({ amountMinor, currency });
}

export class CurrencyMismatchError extends Error {
  constructor(a: Currency, b: Currency) {
    super(`Para birimleri uyuşmuyor: ${a} ≠ ${b}`);
    this.name = 'CurrencyMismatchError';
  }
}

function assertSameCurrency(a: Money, b: Money): void {
  if (a.currency !== b.currency) throw new CurrencyMismatchError(a.currency, b.currency);
}

export function addMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.amountMinor + b.amountMinor, a.currency);
}

export function subtractMoney(a: Money, b: Money): Money {
  assertSameCurrency(a, b);
  return money(a.amountMinor - b.amountMinor, a.currency);
}

/**
 * Tutarı baz puan (1 bp = %0,01) oranıyla çarpar ve yarım-yukarı (half-up, sıfırdan uzağa)
 * yuvarlar. Komisyon hesapları için ondalık oran yerine tam sayı baz puan kullanılır.
 */
export function applyBasisPoints(value: Money, basisPoints: number): Money {
  if (!Number.isInteger(basisPoints)) throw new RangeError('basisPoints tam sayı olmalı');
  const product = value.amountMinor * basisPoints;
  if (!Number.isSafeInteger(product)) throw new RangeError('Tutar × oran güvenli aralığı aşıyor');
  const sign = product < 0 ? -1 : 1;
  const rounded = sign * Math.floor((Math.abs(product) + 5_000) / 10_000);
  return money(rounded, value.currency);
}

/**
 * Makine okunur ondalık tutar (`1234.50`): schema.org `price` ve dışa aktarım içindir.
 * Ekranda gösterim için `formatMoney` kullanılır.
 */
export function decimalAmount(value: Money): string {
  const digits: number = MINOR_UNIT_DIGITS[value.currency];
  const sign = value.amountMinor < 0 ? '-' : '';
  const text = String(Math.abs(value.amountMinor)).padStart(digits + 1, '0');
  return digits === 0
    ? `${sign}${text}`
    : `${sign}${text.slice(0, -digits)}.${text.slice(-digits)}`;
}
