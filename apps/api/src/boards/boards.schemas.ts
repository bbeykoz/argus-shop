import { z } from 'zod';

export const BOARD_CHOICES = ['LOVE', 'MAYBE', 'NO'] as const;
export const BOARD_MIN_ITEMS = 2;
/** Şemanın üst sınırı; geçerli sınır market ayarındadır (`boards.maxItems`). */
const ITEMS_LIMIT = 20;
export const BOARD_TOKEN = /^[\w-]{16}$/;

export const boardCreateSchema = z.strictObject({
  title: z
    .string()
    .trim()
    .max(60)
    .transform((value) => value || null)
    .nullish(),
  listingIds: z
    .array(z.uuid())
    .min(BOARD_MIN_ITEMS)
    .max(ITEMS_LIMIT)
    .refine((ids) => new Set(ids).size === ids.length),
});
export type BoardCreateInput = z.output<typeof boardCreateSchema>;

export const boardVoteSchema = z.strictObject({
  listingId: z.uuid(),
  /** `null`: oyunu geri alır. */
  choice: z.enum(BOARD_CHOICES).nullable(),
  /** Önceki oyda verilen kimlik; yoksa ad ister. */
  voter: z.strictObject({ id: z.uuid(), secret: z.string().regex(/^[\w-]{22}$/) }).optional(),
  name: z.string().trim().max(30).optional(),
  /** Listeyi hazırlayan kendisi oy veriyor: ona bildirim gitmez. */
  own: z.boolean().default(false),
});
export type BoardVoteInput = z.output<typeof boardVoteSchema>;
