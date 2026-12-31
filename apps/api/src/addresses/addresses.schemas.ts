import { z } from 'zod';
import { addressSchema } from '../orders/orders.schemas.js';

/** Kullanıcı başına kayıtlı adres sınırı. */
export const MAX_SAVED_ADDRESSES = 10;

export const savedAddressSchema = z.strictObject({
  /** Kullanıcının verdiği ad ("Ev", "İş"); boşsa liste adresin kendisini gösterir. */
  label: z
    .string()
    .trim()
    .max(40)
    .transform((value) => value || null)
    .nullish(),
  address: addressSchema,
  isDefault: z.boolean().optional(),
});
export type SavedAddressInput = z.output<typeof savedAddressSchema>;
