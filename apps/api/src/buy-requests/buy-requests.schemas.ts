import { z } from 'zod';

/** Uzunluk ve tutar sınırları market ayarında; burada yalnızca kaba üst sınır. */
export const buyRequestSchema = z.strictObject({
  categoryId: z.uuid(),
  title: z.string().min(1).max(500),
  description: z.string().max(5000).optional(),
  /** En fazla ödenecek tutar (kuruş/cent); verilmezse teklife açık. */
  budgetMinor: z.number().int().positive().refine(Number.isSafeInteger).nullish(),
  /** İl / област. */
  placeId: z.uuid().nullish(),
});
export type BuyRequestInput = z.output<typeof buyRequestSchema>;

/** Moderatör kararı: yayında bırak (şikâyetler reddedilir) ya da gerekçesiyle gizle. */
export const BUY_REQUEST_DECISIONS = ['PUBLISH', 'HIDE'] as const;
export type BuyRequestDecision = (typeof BUY_REQUEST_DECISIONS)[number];

export const buyRequestDecisionSchema = z.strictObject({
  decision: z.enum(BUY_REQUEST_DECISIONS),
  note: z.string().max(500).optional(),
});
