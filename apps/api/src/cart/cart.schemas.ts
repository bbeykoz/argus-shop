import { z } from 'zod';
import { couponCodeSchema } from '../coupons/coupons.schemas.js';
import { addressSchema } from '../orders/orders.schemas.js';

export const cartItemSchema = z.strictObject({
  /** Yalnızca anında teslimli dijitalde 1'den fazla olabilir. */
  quantity: z.number().int().min(1).max(100).default(1),
});

/** Girişsiz sepet (giydirme d5): çerezdeki veya cihazdaki satırlar. Sayı sınırı marketten. */
export const guestCartSchema = z.strictObject({
  items: z
    .array(
      z.strictObject({
        listingId: z.uuid(),
        /** Beden veya renk seçeneği (ADR-0138). */
        variantId: z.uuid().optional(),
        quantity: z.number().int().min(1).max(100),
      }),
    )
    .max(50),
});

export const cartCheckoutSchema = z.strictObject({
  /** Sepette kargolu ürün varsa zorunlu; bütün siparişlerde aynı adres kullanılır. */
  address: addressSchema.optional(),
  /** Alıcının ekranda gördüğü toplam: sunucunun hesabından farklıysa sipariş açılmaz. */
  expectedTotalMinor: z.number().int().min(1),
  /** Kupon kodu; geçmezse sipariş açılmaz ve nedeni döner. */
  coupon: couponCodeSchema.optional(),
});

export type CartItemInput = z.output<typeof cartItemSchema>;
export type GuestCartInput = z.output<typeof guestCartSchema>;
export type CartCheckoutInput = z.output<typeof cartCheckoutSchema>;
