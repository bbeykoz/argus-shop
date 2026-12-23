import { MESSAGE_MAX, MESSAGE_REPORT_NOTE_MAX, MESSAGE_REPORT_REASONS } from '@argus/types';
import { z } from 'zod';

const text = z.string().max(MESSAGE_MAX * 2);

export const startConversationSchema = z.strictObject({
  listingId: z.uuid(),
  text,
});

export const sendMessageSchema = z.strictObject({ text });

export const offerSchema = z.strictObject({
  amountMinor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
});

export const blockSchema = z.strictObject({
  userId: z.string().min(1).max(50),
});

export const messageReportSchema = z.strictObject({
  reason: z.enum(MESSAGE_REPORT_REASONS),
  note: z
    .string()
    .max(MESSAGE_REPORT_NOTE_MAX * 2)
    .optional(),
  messageId: z.string().min(1).max(50).optional(),
});

export type MessageReportInput = z.output<typeof messageReportSchema>;

/** Moderatör kararı (Faz 4f): reddet veya şikâyet edilen tarafı süreli kısıtla. */
export const messageReportResolveSchema = z.strictObject({
  decision: z.enum(['DISMISS', 'RESTRICT']),
});
