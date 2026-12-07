import { LOCALES } from '@argus/types';
import { z } from 'zod';
import { MODERATION_ACTIONS, MODERATION_REASONS } from './scanner.js';

const term = z.string().trim().min(1).max(100);

export const ruleCreateSchema = z.strictObject({
  term,
  locale: z.enum(LOCALES).nullable().default(null),
  wholeWord: z.boolean().default(false),
  action: z.enum(MODERATION_ACTIONS),
  reason: z.enum(MODERATION_REASONS),
});

export const ruleUpdateSchema = z
  .strictObject({
    term: term.optional(),
    locale: z.enum(LOCALES).nullable().optional(),
    wholeWord: z.boolean().optional(),
    action: z.enum(MODERATION_ACTIONS).optional(),
    reason: z.enum(MODERATION_REASONS).optional(),
    active: z.boolean().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, { message: 'empty' });

export const ruleTestSchema = z.strictObject({
  text: z.string().min(1).max(5000),
  locale: z.enum(LOCALES),
});

export const ruleQuerySchema = z.object({
  q: z.string().max(100).optional(),
  reason: z.enum(MODERATION_REASONS).optional(),
  action: z.enum(MODERATION_ACTIONS).optional(),
  active: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  cursor: z.string().optional(),
});
