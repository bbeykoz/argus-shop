import { z } from 'zod';

const common = {
  minQuantity: z.number().int().min(2).max(50),
  /** Kategori anahtarı; yoksa mağazanın bütün ürünleri. */
  categoryKey: z.string().trim().min(1).max(100).nullish(),
  /** Bugünden başlayarak geçerlilik süresi. */
  days: z.number().int().min(1).max(365),
};

/** "N al M öde" ya da "N ve üstü %X"; market sınırları serviste denetlenir. */
export const multiBuyInputSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('BUY_PAY'),
    payQuantity: z.number().int().min(1).max(49),
    ...common,
  }),
  z.strictObject({
    kind: z.literal('QUANTITY'),
    /** Tam yüzde (baz puan). */
    percentBps: z.number().int().min(100).max(9_000).multipleOf(100),
    ...common,
  }),
]);
export type MultiBuyInput = z.output<typeof multiBuyInputSchema>;
