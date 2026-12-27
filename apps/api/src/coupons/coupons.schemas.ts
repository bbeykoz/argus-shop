import { z } from 'zod';

/** Sipariş ve sepette kupon alanı; biçimi serviste düzeltilir (boşluk, tire, küçük harf). */
export const couponCodeSchema = z.string().trim().min(1).max(40);

const amount = z.number().int().positive().max(1_000_000_000);

const common = {
  code: couponCodeSchema,
  minBasketMinor: z.number().int().min(0).max(1_000_000_000).default(0),
  /** Bugünden başlayarak geçerlilik süresi. */
  days: z.number().int().min(1).max(365),
  usageLimit: z.number().int().min(1).max(1_000_000).nullish(),
  /** Herkese gösterilsin mi; değilse yalnızca kodu bilen kullanır. */
  listed: z.boolean().default(true),
};

export const couponInputSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('FIXED'), amountMinor: amount, ...common }),
  z.strictObject({
    kind: z.literal('PERCENT'),
    /** Tam yüzde (baz puan). */
    percentBps: z.number().int().min(100).max(10_000).multipleOf(100),
    maxDiscountMinor: amount.nullish(),
    ...common,
  }),
]);
export type CouponInput = z.output<typeof couponInputSchema>;
