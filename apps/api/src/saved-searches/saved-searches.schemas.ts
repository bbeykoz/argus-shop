import { DEPARTMENT_IDS } from '@argus/config';
import { z } from 'zod';
import { drawnArea, type SEARCH_SORTS } from '../search/search.schemas.js';

export const SEARCH_NAME_MAX = 80;
/** Kayıtlı aramada en çok bu kadar kategori alanı süzgeci. */
const ATTRIBUTE_FILTERS_MAX = 30;

/** Konumsuz sıralamalar (yakınlık kayıtlı aramada anlamsız). */
const SAVED_SORTS = [
  'recommended',
  'newest',
  'popular',
  'priceAsc',
  'priceDesc',
] as const satisfies readonly (typeof SEARCH_SORTS)[number][];

const name = z.string().trim().min(1).max(SEARCH_NAME_MAX);
const amount = z.number().int().min(0).refine(Number.isSafeInteger);

/**
 * Kayıtlı aramanın süzgeçleri: arama API'sinin (ADR-0020) kalıcı parçası. Konum, sayfa ve tarih
 * penceresi kaydedilmez; "yeni ilan" özeti kendi tarih penceresini kullanır. Faz 2e kayıtları
 * (`placeId`, `priceMin`, `priceMax`, `sort`) bu şemaya uyar.
 */
export const savedSearchFiltersSchema = z.strictObject({
  q: z.string().trim().min(1).max(200).optional(),
  placeId: z.uuid().optional(),
  /** Haritada çizilen alan (ADR-0142): yeni ilan özeti yalnızca bu alana bakar. */
  drawn: drawnArea.optional(),
  priceMin: amount.optional(),
  priceMax: amount.optional(),
  safePay: z.literal(true).optional(),
  business: z.boolean().optional(),
  photos: z.literal(true).optional(),
  store: z.literal(true).optional(),
  /** Mağaza bölümü (giydirme d4); yalnızca `store` ile aranır. */
  department: z.enum(DEPARTMENT_IDS).optional(),
  freeShipping: z.literal(true).optional(),
  topRated: z.literal(true).optional(),
  fast: z.literal(true).optional(),
  noReplaced: z.literal(true).optional(),
  noPaint: z.literal(true).optional(),
  sort: z.enum(SAVED_SORTS).optional(),
  attributes: z
    .record(
      z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,49}$/),
      z.strictObject({
        values: z.array(z.string().min(1).max(100)).min(1).max(50).optional(),
        min: z.number().finite().optional(),
        max: z.number().finite().optional(),
      }),
    )
    .refine((value) => Object.keys(value).length <= ATTRIBUTE_FILTERS_MAX, {
      message: 'argus.too_big',
    })
    .optional(),
});
export type SavedSearchFilters = z.output<typeof savedSearchFiltersSchema>;

export const savedSearchCreateSchema = z.strictObject({
  name,
  categoryId: z.uuid().nullable().optional(),
  filters: savedSearchFiltersSchema.default({}),
  notify: z.boolean().optional(),
});

export const savedSearchUpdateSchema = z
  .strictObject({ name, notify: z.boolean() })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'argus.too_small' });
