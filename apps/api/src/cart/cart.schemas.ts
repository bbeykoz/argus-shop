import { z } from 'zod';
import { addressSchema } from '../orders/orders.schemas.js';

export const cartItemSchema = z.strictObject({
  /** Yalnızca anında teslimli dijitalde 1'den fazla olabilir. */
  quantity: z.number().int().min(1).max(100).default(1),
});

export const cartCheckoutSchema = z.strictObject({
  /** Sepette kargolu ürün varsa zorunlu; bütün siparişlerde aynı adres kullanılır. */
  address: addressSchema.optional(),
  /** Alıcının ekranda gördüğü toplam: sunucunun hesabından farklıysa sipariş açılmaz. */
  expectedTotalMinor: z.number().int().min(1),
});

export type CartItemInput = z.output<typeof cartItemSchema>;
export type CartCheckoutInput = z.output<typeof cartCheckoutSchema>;
