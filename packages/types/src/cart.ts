import type { Money } from './money.js';

/**
 * Sepetin web ve mobil ortak kuralları (giydirme d5, ADR-0103). Girişsiz sepet yalnızca ilan
 * kimliği ve adet taşır: web'de çerezde, uygulamada cihazda durur. Fiyat ve uygunluk API'dedir.
 */
export interface GuestLine {
  readonly listingId: string;
  /** Beden veya renk seçeneği (ADR-0138); seçeneksiz üründe yoktur. */
  readonly variantId?: string;
  readonly quantity: number;
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_QUANTITY = 100;
/** Bir satır en çok 78 karakterdir; sınırın üstündeki değer hiç okunmaz. */
const MAX_LENGTH = 50 * 78;

/**
 * Sepet satırının kimliği: ilan ya da ilan ve seçeneği (`<ilan>_<seçenek>`). Aynı ürünün iki
 * bedeni sepette iki satırdır.
 */
export const cartRef = (line: {
  readonly listingId: string;
  readonly variantId?: string | null | undefined;
}): string => (line.variantId ? `${line.listingId}_${line.variantId}` : line.listingId);

/** Satır kimliğini ayırır; biçimi bozuksa `null`. */
export function parseCartRef(
  ref: string,
): { readonly listingId: string; readonly variantId?: string } | null {
  const [listingId = '', variantId, ...rest] = ref.split('_');
  if (rest.length > 0 || !ID.test(listingId)) return null;
  if (variantId === undefined) return { listingId };
  return ID.test(variantId) ? { listingId, variantId } : null;
}

/** Kayıtlı satırlar; bozuk, yinelenen ve sınırın üstündeki satır atılır. */
export function parseGuestCart(value: string | null | undefined, max: number): GuestLine[] {
  if (!value || value.length > MAX_LENGTH) return [];
  const lines = new Map<string, GuestLine>();
  for (const part of value.split('~')) {
    if (lines.size >= max) break;
    const [ref = '', raw = ''] = part.split('.');
    const quantity = /^\d{1,3}$/.test(raw) ? Number(raw) : 0;
    const target = parseCartRef(ref);
    if (!target || quantity < 1 || quantity > MAX_QUANTITY) continue;
    if (!lines.has(ref)) lines.set(ref, { ...target, quantity });
  }
  return [...lines.values()];
}

export const serializeGuestCart = (lines: readonly GuestLine[]): string =>
  lines.map((line) => `${cartRef(line)}.${line.quantity}`).join('~');

/** Satırın (`cartRef`) adedini yazar; 0 satırı çıkarır. */
export function putGuestLine(
  lines: readonly GuestLine[],
  ref: string,
  quantity: number,
): GuestLine[] {
  if (quantity < 1) return lines.filter((line) => cartRef(line) !== ref);
  const target = parseCartRef(ref);
  if (!target) return [...lines];
  return lines.some((line) => cartRef(line) === ref)
    ? lines.map((line) => (cartRef(line) === ref ? { ...target, quantity } : line))
    : [...lines, { ...target, quantity }];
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
    readonly variantId?: string | undefined;
    readonly quantity: number;
    readonly mode: 'add' | 'set';
    /** Sepetteki en çok ürün sayısı (market ayarı). */
    readonly max: number;
  },
): GuestPutResult {
  if (!fresh) return { ok: false, reason: 'payment.errors.listingUnavailable' };
  if (fresh.reason) return { ok: false, reason: fresh.reason };
  const ref = cartRef(wanted);
  const current = lines.find((line) => cartRef(line) === ref)?.quantity ?? 0;
  if (current === 0 && lines.length >= wanted.max) {
    return { ok: false, reason: 'payment.errors.cartFull', max: wanted.max };
  }
  const quantity = wanted.mode === 'add' ? current + wanted.quantity : wanted.quantity;
  return {
    ok: true,
    lines: putGuestLine(lines, ref, Math.min(quantity, fresh.maxQuantity, MAX_QUANTITY)),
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
