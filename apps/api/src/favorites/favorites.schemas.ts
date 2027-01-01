import { z } from 'zod';
import { searchText } from '../common/title-search.js';
import { FAVORITE_SHOWS, FAVORITE_SORTS } from './favorite-view.js';

export const LIST_NAME_MAX = 60;

export const NOTE_MAX = 500;
/** İlan notu: boş bırakılınca silinir. */
const note = z
  .string()
  .trim()
  .max(NOTE_MAX)
  .transform((value) => value || null);

const listName = z.string().trim().min(1).max(LIST_NAME_MAX);

/** Favoriye ekleme: isteğe bağlı liste ve not. Aynı ilan yeniden eklenirse verilenler değişir. */
export const favoriteAddSchema = z.strictObject({
  listId: z.uuid().nullable().optional(),
  note: note.optional(),
});

export const favoriteUpdateSchema = z
  .strictObject({ listId: z.uuid().nullable(), notify: z.boolean(), note })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'argus.too_small' });

/** Favorilere özel fiyat (kuruş/cent). */
export const favoriteOfferSchema = z.strictObject({
  amountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});

/** Favoriler listesi: arama, sıra ve süzgeç (ADR-0146); tanınmayan değer varsayılana düşer. */
export const favoriteViewSchema = z.object({
  q: z.unknown().transform(searchText),
  sort: z.enum(FAVORITE_SORTS).catch('newest'),
  show: z.enum(FAVORITE_SHOWS).catch('all'),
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
