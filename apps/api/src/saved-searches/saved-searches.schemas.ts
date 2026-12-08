import { z } from 'zod';
import { browseFiltersSchema } from '../listings/listings.schemas.js';

export const SEARCH_NAME_MAX = 80;

const name = z.string().trim().min(1).max(SEARCH_NAME_MAX);

export const savedSearchCreateSchema = z.strictObject({
  name,
  categoryId: z.uuid().nullable().optional(),
  filters: browseFiltersSchema.default({}),
  notify: z.boolean().optional(),
});

export const savedSearchUpdateSchema = z
  .strictObject({ name, notify: z.boolean() })
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'argus.too_small' });
