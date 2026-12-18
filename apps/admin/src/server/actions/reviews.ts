'use server';

import type { FormState } from '@argus/bff';
import { decodeId } from '@argus/types';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { isReviewDecision, type ReviewDecision } from '../../lib/reviews';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/** Yorum moderasyonu kararı (MODERATOR, Faz 8i, ADR-0061); denetim kaydını API yazar. */
export async function decideReviewAction(
  segment: string,
  id: string,
  decision: ReviewDecision,
): Promise<FormState> {
  return decide(segment, id, decision);
}

/** Gizleme: not zorunlu, yazara gerekçe olarak gider (DSA md. 17, ADR-0065). */
export async function hideReviewAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const note = form.get('note');
  return decide(segment, id, 'HIDE', typeof note === 'string' ? note : '');
}

async function decide(
  segment: string,
  id: string,
  decision: ReviewDecision,
  note?: string,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || decodeId(id)?.market !== market || !isReviewDecision(decision)) {
    const t = await getTranslations('common');
    return { status: 'error', message: t('errors.notFound') };
  }
  const result = await api(adminPath(market, `/reviews/${encodeURIComponent(id)}/decide`), {
    method: 'POST',
    body: note === undefined ? { decision } : { decision, note },
  });
  if (!result.ok) return failure(result.error, note === undefined ? undefined : { note });
  revalidatePath('/[locale]/[market]/reviews', 'page');
  const t = await getTranslations('admin.reviews.done');
  return success(t(decision));
}
