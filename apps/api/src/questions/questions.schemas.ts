import { z } from 'zod';

/** Uzunluk sınırı market ayarında; burada yalnızca kaba üst sınır (normalleştirmeden önce). */
export const questionTextSchema = z.strictObject({
  text: z.string().min(1).max(2000),
});

/**
 * Moderatör kararı: yayında bırak (şikâyetler reddedilir), soruyu cevabıyla gizle veya yalnızca
 * satıcının cevabını kaldır.
 */
export const QUESTION_DECISIONS = ['PUBLISH', 'HIDE', 'REMOVE_ANSWER'] as const;
export type QuestionDecision = (typeof QUESTION_DECISIONS)[number];

export const questionDecisionSchema = z.strictObject({
  decision: z.enum(QUESTION_DECISIONS),
  note: z.string().max(500).optional(),
});
