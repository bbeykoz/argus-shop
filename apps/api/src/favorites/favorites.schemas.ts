import { z } from 'zod';

export const LIST_NAME_MAX = 60;

const listName = z.string().trim().min(1).max(LIST_NAME_MAX);

/** Favoriye ekleme: isteğe bağlı liste. Aynı ilan yeniden eklenirse yalnızca liste değişir. */
export const favoriteAddSchema = z.strictObject({ listId: z.uuid().nullable().optional() });

export const favoriteUpdateSchema = z
  .strictObject({ listId: z.uuid().nullable(), notify: z.boolean() })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'argus.too_small' });

/** Favorilere özel fiyat (kuruş/cent). */
export const favoriteOfferSchema = z.strictObject({
  amountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});

export const favoriteListSchema = z.strictObject({ name: listName });

/** Kalp düğmeleri için toplu sorgu: `?ids=a,b,c` (en fazla 50). */
export const favoriteIdsSchema = z.strictObject({
  ids: z
    .string()
    .max(50 * 37)
    .transform((value) => value.split(',').filter(Boolean))
    .pipe(z.array(z.uuid()).max(50)),
});
