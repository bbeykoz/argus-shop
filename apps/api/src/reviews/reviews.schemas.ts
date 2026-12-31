import { z } from 'zod';

/** Yorum şikâyeti nedenleri (Faz 8i). Çeviri: `review.reportReasons.*`. */
export const REVIEW_REPORT_REASONS = [
  'OFFENSIVE',
  'FALSE_CLAIM',
  'PERSONAL_DATA',
  'OFF_PLATFORM',
  'OTHER',
] as const;

export const REVIEW_REPORT_NOTE_MAX = 500;

/** Uzunluk sınırı market ayarında; burada yalnızca kaba üst sınır (normalleştirmeden önce). */
const comment = z.string().max(2000);

export const reviewSchema = z.strictObject({
  rating: z.number().int().min(1).max(5),
  comment: comment.optional(),
  /** Sırayla fotoğraflar: kalan fotoğrafın kimliği ya da yeni yüklemenin anahtarı. */
  photos: z.array(z.string().min(1).max(200)).max(10).optional(),
});

/** Yükleme isteği: tür ve boyut imzaya girer, asıl denetim serviste. */
export const reviewPhotoUploadSchema = z.strictObject({
  contentType: z.string().max(100),
  size: z.number().int(),
});
export type ReviewInput = z.output<typeof reviewSchema>;

export const reviewReplySchema = z.strictObject({
  text: z.string().min(1).max(1000),
});

export const reviewReportSchema = z.strictObject({
  reason: z.enum(REVIEW_REPORT_REASONS),
  note: z
    .string()
    .max(REVIEW_REPORT_NOTE_MAX * 2)
    .optional(),
});
export type ReviewReportInput = z.output<typeof reviewReportSchema>;

/**
 * Moderatör kararı: yayınla (şikâyetler reddedilir), gizle (ortalamadan çıkar) veya yalnızca
 * satıcının yanıtını ya da fotoğrafları kaldır.
 */
export const REVIEW_DECISIONS = ['PUBLISH', 'HIDE', 'REMOVE_REPLY', 'REMOVE_PHOTOS'] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

export const reviewDecisionSchema = z.strictObject({
  decision: z.enum(REVIEW_DECISIONS),
  note: z.string().max(500).optional(),
});
