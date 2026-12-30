'use server';

import type { FormState } from '@argus/bff';
import { decodeId } from '@argus/types';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import type { BuyRequestDecision } from '../../lib/buy-requests';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/** Alım ilanı yayında kalır (MODERATOR, ADR-0134); denetim kaydını API yazar. */
export async function keepBuyRequestAction(segment: string, id: string): Promise<FormState> {
  return decide(segment, id, 'PUBLISH');
}

/** Gizleme: not zorunlu, sahibine gerekçe olarak gider (DSA md. 17). */
export async function hideBuyRequestAction(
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
  decision: BuyRequestDecision,
  note?: string,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || decodeId(id)?.market !== market) {
    const t = await getTranslations('common');
    return { status: 'error', message: t('errors.notFound') };
  }
  const result = await api(adminPath(market, `/buy-requests/${encodeURIComponent(id)}/decide`), {
    method: 'POST',
    body: note === undefined ? { decision } : { decision, note },
  });
  if (!result.ok) return failure(result.error, note === undefined ? undefined : { note });
  revalidatePath('/[locale]/[market]/buy-requests', 'page');
  const t = await getTranslations('admin.buyRequests.done');
  return success(t(decision));
}
