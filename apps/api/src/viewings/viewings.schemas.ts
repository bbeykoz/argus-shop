import { z } from 'zod';

/** Sınırlar market ayarında; burada yalnızca kaba üst sınır. */
export const viewingPlanSchema = z.strictObject({
  times: z.array(z.iso.datetime()).max(500),
  note: z.string().max(1000).nullish(),
});
export type ViewingPlanInput = z.output<typeof viewingPlanSchema>;
