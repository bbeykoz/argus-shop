import type { MoneyView } from './listing-api';

/** Alıcının favorisindeki ilanda kendisine özel fiyat (API `FavoriteOffersService`, ADR-0130). */
export interface FavoriteOffer {
  readonly id: string;
  readonly listingId: string;
  readonly amount: MoneyView;
  readonly expiresAt: string;
  /** İlan Güvenli Öde ile alınabiliyor; değilse kabul sohbeti açar. */
  readonly payable: boolean;
  readonly accepted: FavoriteOfferLinks | null;
}

export interface FavoriteOfferLinks {
  readonly conversationId: string;
  readonly checkoutOfferId: string | null;
}

/** Satıcının özel fiyat ekranı. */
export interface FavoriteOfferOptions {
  readonly enabled: boolean;
  readonly listing: { readonly id: string; readonly title: string };
  readonly price: MoneyView | null;
  readonly active: boolean;
  readonly audience: number;
  readonly bounds: { readonly min: number; readonly max: number } | null;
  readonly hours: number;
  readonly nextAt: string | null;
  readonly offers: readonly {
    readonly id: string;
    readonly amount: MoneyView;
    readonly recipients: number;
    readonly accepted: number;
    readonly status: 'LIVE' | 'EXPIRED' | 'CANCELLED';
    readonly createdAt: string;
    readonly expiresAt: string;
  }[];
}

const PRESET_RATES = [0.05, 0.1, 0.15, 0.2, 0.3] as const;
/** Tam lira/avro: hazır tutarlar kuruşsuz yazılır. */
const UNIT = 100;

/** Fiyata göre indirim oranı, tam yüzdeye aşağı yuvarlanır: gösterilen indirim verilenden büyük olmaz. */
export function savingRate(priceMinor: number, amountMinor: number): number {
  if (priceMinor <= 0 || amountMinor >= priceMinor) return 0;
  return Math.floor(((priceMinor - amountMinor) * 100) / priceMinor) / 100;
}

/** Verilebilecek aralıkta kalan hazır indirimler; aynı tutara düşenler tekrarlanmaz. */
export function offerPresets(
  priceMinor: number,
  bounds: { readonly min: number; readonly max: number },
): readonly { readonly rate: number; readonly amountMinor: number }[] {
  const seen = new Set<number>();
  return PRESET_RATES.flatMap((rate) => {
    const amountMinor = Math.floor((priceMinor * (1 - rate)) / UNIT) * UNIT;
    if (amountMinor < bounds.min || amountMinor > bounds.max || seen.has(amountMinor)) return [];
    seen.add(amountMinor);
    return [{ rate, amountMinor }];
  });
}
