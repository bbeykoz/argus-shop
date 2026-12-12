import { CARRIERS } from '@argus/config';
import { z } from 'zod';
import { addressSchema } from '../orders/orders.schemas.js';
import { EVIDENCE_TYPES } from './dispute-evidence.js';

const REASONS = [
  'NOT_ARRIVED',
  'NOT_AS_DESCRIBED',
  'DAMAGED',
  'COUNTERFEIT',
  'MISSING_PARTS',
  'NOT_WORKING',
  'DEAL_NOT_COMPLETED',
] as const;

const uploadKeys = z.array(z.string().max(300)).max(20).default([]);

export const evidenceUploadSchema = z.strictObject({
  contentType: z.enum(EVIDENCE_TYPES),
  size: z.number().int().positive(),
});

export const openDisputeSchema = z.strictObject({
  reason: z.enum(REASONS),
  description: z.string().trim().min(10).max(2000),
  uploadKeys,
});

export const acceptDisputeSchema = z.strictObject({
  /** Ürün iade kargosuyla gelecekse zorunlu (Faz 7b gönderiyi bu adrese açar). */
  returnAddress: addressSchema.optional(),
});

export const contestDisputeSchema = z.strictObject({
  statement: z.string().trim().min(10).max(2000),
  uploadKeys,
});

/** Alıcı iade kargo kodu alır (yalnızca platform kodu, ADR-0045). */
export const returnShipmentSchema = z.strictObject({ carrier: z.enum(CARRIERS) });

/** Satıcı iadeyi beklenen durumda almadı: açıklama ve en az bir kanıt (hakeme geçer). */
export const rejectReturnSchema = contestDisputeSchema;

/** Taraf hakem kararına itiraz eder (bir kez). */
export const appealDisputeSchema = z.strictObject({
  statement: z.string().trim().min(10).max(2000),
});

export type EvidenceUploadInput = z.output<typeof evidenceUploadSchema>;
export type OpenDisputeInput = z.output<typeof openDisputeSchema>;
export type AcceptDisputeInput = z.output<typeof acceptDisputeSchema>;
export type ContestDisputeInput = z.output<typeof contestDisputeSchema>;
export type ReturnShipmentInput = z.output<typeof returnShipmentSchema>;
export type RejectReturnInput = z.output<typeof rejectReturnSchema>;
export type AppealDisputeInput = z.output<typeof appealDisputeSchema>;
