import { GARAGE_REMINDERS } from '@argus/config';
import { z } from 'zod';

/** Garajdaki araç ya da ev. Alan değerlerini kategori şeması denetler. */
export const garageItemSchema = z.strictObject({
  categoryId: z.uuid(),
  /** Kullanıcının verdiği ad; boşsa alanlardan yazılır. */
  name: z
    .string()
    .trim()
    .max(40)
    .transform((value) => value || null)
    .nullish(),
  attributes: z.record(z.string().max(60), z.unknown()),
  placeId: z.uuid().nullish(),
  /** Tür → son gün; verilmeyen tür silinir. */
  dates: z.partialRecord(z.enum(GARAGE_REMINDERS), z.iso.date()).default({}),
});
export type GarageItemInput = z.output<typeof garageItemSchema>;
