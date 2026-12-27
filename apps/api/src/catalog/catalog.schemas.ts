import { MARKETS } from '@argus/types';
import { z } from 'zod';

const name = z.string().trim().min(1).max(100);
const label = z.string().trim().min(1).max(300);
const slug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const short = z.string().trim().min(1).max(50);

/** Üç dil zorunlu (CLAUDE.md 6.2: eksik çeviri yok). */
const names = z.strictObject({ tr: name, bg: name, en: name });
const partial = <T extends z.ZodType>(value: T) =>
  z.strictObject({ tr: value, bg: value, en: value }).partial();

const listingType = z.enum(['PHYSICAL', 'REAL_ESTATE', 'VEHICLE', 'SERVICE', 'JOB', 'DIGITAL']);
const attributeType = z.enum(['TEXT', 'NUMBER', 'SELECT', 'MULTISELECT', 'DATE', 'BOOLEAN']);
const attributeKey = z.string().regex(/^[a-z][a-zA-Z0-9]{0,49}$/);
const sortOrder = z.int().min(-100_000).max(100_000);
const bound = z.number().finite().nullable();

export const categoryCreateSchema = z.strictObject({
  key: z
    .string()
    .max(100)
    .regex(/^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)*$/),
  parentId: z.uuid().nullable().optional(),
  listingType: listingType.optional(),
  icon: z
    .string()
    .regex(/^[a-z0-9-]{1,50}$/)
    .nullable()
    .optional(),
  sortOrder: sortOrder.optional(),
  enabled: z.boolean().optional(),
  names,
  slugs: partial(slug).optional(),
});

export const categoryUpdateSchema = categoryCreateSchema
  .omit({ key: true, names: true })
  .extend({ names: partial(name).optional() })
  .refine((value) => Object.keys(value).length > 0);

export const attributeCreateSchema = z.strictObject({
  key: attributeKey,
  type: attributeType,
  required: z.boolean().optional(),
  filterable: z.boolean().optional(),
  dependsOn: attributeKey.nullable().optional(),
  min: bound.optional(),
  max: bound.optional(),
  maxLength: z.int().min(1).max(5000).nullable().optional(),
  sortOrder: sortOrder.optional(),
  names,
  units: partial(short).optional(),
  hints: partial(label).optional(),
});

export const attributeUpdateSchema = attributeCreateSchema
  .omit({ key: true, type: true, names: true })
  .extend({ names: partial(name).optional() })
  .refine((value) => Object.keys(value).length > 0);

const optionValue = z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/);

export const optionCreateSchema = z.strictObject({
  value: optionValue,
  parentValue: optionValue.optional(),
  labels: z.strictObject({ tr: label, bg: label, en: label }),
  sortOrder: sortOrder.optional(),
});

export const optionUpdateSchema = z
  .strictObject({
    labels: partial(label).optional(),
    /** Oyunun kısa tanıtımı; boş metin kaldırır. */
    descriptions: partial(z.string().trim().max(300)).optional(),
    sortOrder: sortOrder.optional(),
    archived: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0);

export const optionImportSchema = z.strictObject({ csv: z.string().min(1).max(90_000) });
export const syncSchema = z.strictObject({ targetMarket: z.enum(MARKETS) });
