'use server';

import type { FormState } from '@argus/bff';
import { decodeId } from '@argus/types';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { isQuestionDecision, type QuestionDecision } from '../../lib/questions';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/** Soru yayında kalır (MODERATOR, giydirme e3, ADR-0108); denetim kaydını API yazar. */
export async function keepQuestionAction(segment: string, id: string): Promise<FormState> {
  return decide(segment, id, 'PUBLISH');
}

/** Gizleme ve cevabı kaldırma: not zorunlu, içeriğin sahibine gerekçe olarak gider (DSA md. 17). */
export async function removeQuestionAction(
  segment: string,
  id: string,
  decision: Exclude<QuestionDecision, 'PUBLISH'>,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const note = form.get('note');
  return decide(segment, id, decision, typeof note === 'string' ? note : '');
}

async function decide(
  segment: string,
  id: string,
  decision: QuestionDecision,
  note?: string,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || decodeId(id)?.market !== market || !isQuestionDecision(decision)) {
    const t = await getTranslations('common');
    return { status: 'error', message: t('errors.notFound') };
  }
  const result = await api(adminPath(market, `/questions/${encodeURIComponent(id)}/decide`), {
    method: 'POST',
    body: note === undefined ? { decision } : { decision, note },
  });
  if (!result.ok) return failure(result.error, note === undefined ? undefined : { note });
  revalidatePath('/[locale]/[market]/questions', 'page');
  const t = await getTranslations('admin.questions.done');
  return success(t(decision));
}
