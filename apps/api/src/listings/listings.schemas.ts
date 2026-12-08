import { DELIVERY_OPTIONS, LISTING_STATUSES, LOCALES } from '@argus/types';
import { z } from 'zod';
import { PHOTO_CONTENT_TYPES } from './listing-photos.js';
import { DESCRIPTION_MAX, NEIGHBORHOOD_MAX, TITLE_MAX } from './listing-rules.js';
import { REJECT_CODES } from './listings.service.js';

export { LISTING_STATUSES };

/** Alan değerleri: en fazla 100 anahtar; değerler kategori şemasıyla ayrıca doğrulanır. */
const attributes = z
  .record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,49}$/), z.unknown())
  .refine((value) => Object.keys(value).length <= 100, { message: 'argus.too_big' });

// Uzunluk sınırları normalleştirmeden sonra serviste de denetlenir; burada kaba üst sınır.
const fields = {
  title: z.string().max(TITLE_MAX * 3),
  description: z.string().max(DESCRIPTION_MAX * 2),
  originalLocale: z.enum(LOCALES),
  attributes,
  priceMinor: z.number().int().min(0).refine(Number.isSafeInteger).nullable(),
  negotiable: z.boolean(),
  swap: z.boolean(),
  delivery: z.array(z.enum(DELIVERY_OPTIONS)).max(DELIVERY_OPTIONS.length),
  safePayment: z.boolean(),
  placeId: z.uuid().nullable(),
  neighborhood: z
    .string()
    .max(NEIGHBORHOOD_MAX * 2)
    .nullable(),
};

const listing = z.strictObject({ categoryId: z.uuid(), ...fields });

/** Taslak: kategori ve başlık yeter; gerisi sonra doldurulur. */
export const listingCreateSchema = listing.partial().required({ categoryId: true, title: true });

export const listingUpdateSchema = listing
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'argus.too_small' });

export const rejectSchema = z.strictObject({
  code: z.enum(REJECT_CODES),
  /** Satıcıya not; OTHER nedeninde zorunlu (serviste denetlenir). */
  note: z.string().max(500).optional(),
});

export const photoUploadSchema = z.strictObject({
  contentType: z.enum(PHOTO_CONTENT_TYPES),
  size: z.int().positive(),
});
export const photoRegisterSchema = z.strictObject({ key: z.string().min(1).max(200) });
export const photoOrderSchema = z.strictObject({ ids: z.array(z.uuid()).min(1).max(50) });

export const BROWSE_SORTS = ['newest', 'priceAsc', 'priceDesc'] as const;
export type BrowseSort = (typeof BROWSE_SORTS)[number];

/** Liste filtreleri (kategori sayfası ve kayıtlı arama ortak). Tutarlar kuruş/cent. */
const amount = z.coerce.number().int().min(0).refine(Number.isSafeInteger);
export const browseFiltersSchema = z.strictObject({
  placeId: z.uuid().optional(),
  priceMin: amount.optional(),
  priceMax: amount.optional(),
  sort: z.enum(BROWSE_SORTS).optional(),
});
export type BrowseFilters = z.output<typeof browseFiltersSchema>;

/** Sorgu dizesi: `?category=&place=&priceMin=&priceMax=&sort=&cursor=`. */
export const browseQuerySchema = z
  .strictObject({
    category: z.uuid().optional(),
    place: z.uuid().optional(),
    priceMin: amount.optional(),
    priceMax: amount.optional(),
    sort: z.enum(BROWSE_SORTS).optional(),
    cursor: z.uuid().optional(),
  })
  .transform(({ category, place, cursor, ...rest }) => ({
    ...rest,
    ...(category ? { categoryId: category } : {}),
    ...(place ? { placeId: place } : {}),
    ...(cursor ? { cursor } : {}),
  }));
