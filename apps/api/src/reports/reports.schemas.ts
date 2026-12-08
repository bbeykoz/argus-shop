import { z } from 'zod';

export const REPORT_REASONS = [
  'PROHIBITED',
  'FRAUD',
  'WRONG_CATEGORY',
  'DUPLICATE',
  'OFFENSIVE',
  'IP_INFRINGEMENT',
  'OTHER',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_NOTE_MAX = 1000;

/** Şikâyet: hazır neden ve not (OTHER nedeninde not zorunlu, serviste denetlenir). */
export const reportSchema = z.strictObject({
  reason: z.enum(REPORT_REASONS),
  note: z
    .string()
    .max(REPORT_NOTE_MAX * 2)
    .optional(),
});

export const REPORT_DECISIONS = ['ACTIONED', 'DISMISSED'] as const;

/** Moderatör kararı: ilanın açık şikâyetlerinin hepsi birlikte kapanır. */
export const reportResolveSchema = z.strictObject({ decision: z.enum(REPORT_DECISIONS) });
