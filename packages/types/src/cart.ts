import type { Money } from './money.js';

/**
 * Sepetin web ve mobil ortak kuralları (giydirme d5, ADR-0103). Girişsiz sepet yalnızca ilan
 * kimliği ve adet taşır: web'de çerezde, uygulamada cihazda durur. Fiyat ve uygunluk API'dedir.
 */
export interface GuestLine {
  readonly listingId: string;
  readonly quantity: number;
}

const LISTING_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_QUANTITY = 100;
/** Bir satır en çok 41 karakterdir; sınırın üstündeki değer hiç okunmaz. */
const MAX_LENGTH = 50 * 41;

/** Kayıtlı satırlar; bozuk, yinelenen ve sınırın üstündeki satır atılır. */
export function parseGuestCart(value: string | null | undefined, max: number): GuestLine[] {
  if (!value || value.length > MAX_LENGTH) return [];
  const lines = new Map<string, GuestLine>();
  for (const part of value.split('~')) {
    if (lines.size >= max) break;
    const [listingId = '', raw = ''] = part.split('.');
    const quantity = /^\d{1,3}$/.test(raw) ? Number(raw) : 0;
    if (!LISTING_ID.test(listingId) || quantity < 1 || quantity > MAX_QUANTITY) continue;
    if (!lines.has(listingId)) lines.set(listingId, { listingId, quantity });
  }
  return [...lines.values()];
}

export const serializeGuestCart = (lines: readonly GuestLine[]): string =>
  lines.map((line) => `${line.listingId}.${line.quantity}`).join('~');

/** Ürünün adedini yazar; 0 satırı çıkarır. */
export function putGuestLine(
  lines: readonly GuestLine[],
  listingId: string,
  quantity: number,
): GuestLine[] {
  if (quantity < 1) return lines.filter((line) => line.listingId !== listingId);
  return lines.some((line) => line.listingId === listingId)
    ? lines.map((line) => (line.listingId === listingId ? { listingId, quantity } : line))
    : [...lines, { listingId, quantity }];
}

export type GuestPutResult =
  | { readonly ok: true; readonly lines: GuestLine[] }
  /** `reason` çeviri anahtarıdır (API ile aynı); `max` yalnızca dolu sepette. */
  | { readonly ok: false; readonly reason: string; readonly max?: number };

/**
 * Girişsiz sepete ekler (`add`) veya adet yazar (`set`). `fresh`, ürünün API önizlemesindeki
 * satırıdır (bir adetle sorulur); adet alınabilir en çok adette durur.
 */
export function guestPut(
  lines: readonly GuestLine[],
  fresh: { readonly reason: string | null; readonly maxQuantity: number } | undefined,
  wanted: {
    readonly listingId: string;
    readonly quantity: number;
    readonly mode: 'add' | 'set';
    /** Sepetteki en çok ürün sayısı (market ayarı). */
    readonly max: number;
  },
): GuestPutResult {
  if (!fresh) return { ok: false, reason: 'payment.errors.listingUnavailable' };
  if (fresh.reason) return { ok: false, reason: fresh.reason };
  const current = lines.find((line) => line.listingId === wanted.listingId)?.quantity ?? 0;
  if (current === 0 && lines.length >= wanted.max) {
    return { ok: false, reason: 'payment.errors.cartFull', max: wanted.max };
  }
  const quantity = wanted.mode === 'add' ? current + wanted.quantity : wanted.quantity;
  return {
    ok: true,
    lines: putGuestLine(
      lines,
      wanted.listingId,
      Math.min(quantity, fresh.maxQuantity, MAX_QUANTITY),
    ),
  };
}

/** Ürün sepete eklendiğinden beri fiyatı değiştiyse yönü ve farkı. */
export function priceChange(line: {
  readonly price: Money | null;
  readonly addedPrice: Money;
}): { readonly direction: 'cheaper' | 'pricier'; readonly amount: Money } | null {
  const { price, addedPrice } = line;
  if (!price || price.currency !== addedPrice.currency) return null;
  const difference = price.amountMinor - addedPrice.amountMinor;
  if (difference === 0) return null;
  return {
    direction: difference < 0 ? 'cheaper' : 'pricier',
    amount: { amountMinor: Math.abs(difference), currency: price.currency },
  };
}
