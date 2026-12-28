import type { CouponsConfig } from './schema.js';

/**
 * Kupon hesabı (rakip 2, ADR-0119). Mağaza kuponunu satıcı karşılar: komisyon indirimli fiyattan
 * alınır. Argus kuponunu platform kendi komisyonundan karşılar: satıcının eline geçen değişmez ve
 * indirim siparişin komisyonunu aşamaz, yani emanete dışarıdan para eklenmez.
 */
export const COUPON_SOURCES = ['STORE', 'PLATFORM'] as const;
export type CouponSource = (typeof COUPON_SOURCES)[number];
export const COUPON_KINDS = ['FIXED', 'PERCENT'] as const;
export type CouponKind = (typeof COUPON_KINDS)[number];

export interface CouponRule {
  readonly kind: CouponKind;
  /** `FIXED`: indirim tutarı (alt birim). */
  readonly amountMinor: number | null;
  /** `PERCENT`: oran (baz puan) ve isteğe bağlı üst sınır. */
  readonly percentBps: number | null;
  readonly maxDiscountMinor: number | null;
  /** Kuponun geçtiği ürünlerin en az toplamı (alt birim); 0: sınır yok. */
  readonly minBasketMinor: number;
}

export interface DiscountLine {
  readonly itemMinor: number;
  /** Bu satırda en çok bu kadar indirim yapılabilir. */
  readonly capMinor: number;
}

export type DiscountResult =
  | { readonly ok: true; readonly totalMinor: number; readonly lines: readonly number[] }
  /** `missingMinor`: alt sınıra kalan tutar (yalnızca `minBasket`). */
  | { readonly ok: false; readonly reason: 'minBasket' | 'none'; readonly missingMinor: number };

/** Satırda en çok indirim: mağazada fiyatın market ayarındaki payı, platformda komisyon. */
export function discountCap(
  source: CouponSource,
  line: { readonly itemMinor: number; readonly commissionMinor: number },
  config: Pick<CouponsConfig, 'maxStoreShareBps'>,
): number {
  return source === 'PLATFORM'
    ? line.commissionMinor
    : Math.floor((line.itemMinor * config.maxStoreShareBps) / 10_000);
}

/**
 * İndirimi satırlara böler. Pay, satırın sınırıyla orantılıdır; kuruş artığı ilk satırlara gider.
 * Toplam her zaman verilen indirime eşittir ve hiçbir satır kendi sınırını aşmaz.
 */
export function splitDiscount(rule: CouponRule, lines: readonly DiscountLine[]): DiscountResult {
  const sum = (pick: (line: DiscountLine) => number) =>
    lines.reduce((total, line) => total + pick(line), 0);
  const basket = sum((line) => line.itemMinor);
  if (basket < rule.minBasketMinor) {
    return { ok: false, reason: 'minBasket', missingMinor: rule.minBasketMinor - basket };
  }
  const wanted =
    rule.kind === 'FIXED'
      ? (rule.amountMinor ?? 0)
      : Math.min(
          Math.floor((basket * (rule.percentBps ?? 0)) / 10_000),
          rule.maxDiscountMinor ?? Infinity,
        );
  const caps = sum((line) => line.capMinor);
  const totalMinor = Math.min(wanted, caps);
  if (totalMinor <= 0) return { ok: false, reason: 'none', missingMinor: 0 };
  // BigInt: tutar çarpımı güvenli tam sayı sınırını aşabilir.
  const shares = lines.map((line) =>
    Number((BigInt(totalMinor) * BigInt(line.capMinor)) / BigInt(caps)),
  );
  let left = totalMinor - shares.reduce((total, share) => total + share, 0);
  for (let i = 0; left > 0; i = (i + 1) % shares.length) {
    if (shares[i]! >= lines[i]!.capMinor) continue;
    shares[i]! += 1;
    left -= 1;
  }
  return { ok: true, totalMinor, lines: shares };
}

const CODE = /^[A-Z0-9]{4,20}$/;
/** Argus kuponlarının öneki; mağaza bu önekle kod açamaz. */
export const PLATFORM_CODE_PREFIX = 'ARGUS';

/** Yazılan kodu saklanan biçime getirir (boşluk ve tire yok sayılır); geçersizse null. */
export function normalizeCouponCode(raw: string): string | null {
  const code = raw.replace(/[\s-]/g, '').toUpperCase();
  return CODE.test(code) ? code : null;
}
