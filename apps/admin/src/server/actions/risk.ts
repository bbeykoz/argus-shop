'use server';

import type { FormState } from '@argus/bff';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { isRiskOrderOf, parseRiskNote } from '../../lib/risk';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * Risk görevlisinin kararı. Market ve sipariş kimliği istemciden gelir: burada biçim denetlenir,
 * yetki API'de (StaffGuard: RISK rolü, 2FA, market).
 */
async function review(
  outcome: 'approve' | 'reject',
  segment: string,
  id: string,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || !isRiskOrderOf(id, market)) {
    const t = await getTranslations('risk.errors');
    return { status: 'error', message: t('notFound') };
  }
  const values = { note: String(form.get('note') ?? '') };
  const parsed = parseRiskNote(form, outcome === 'reject');
  if (!parsed.ok) {
    const tv = await getTranslations('web.validation');
    const t = await getTranslations('admin.risk');
    return { status: 'error', message: t('invalid'), fields: { note: tv(parsed.code) }, values };
  }
  const result = await api(adminPath(market, `/risk/${id}/${outcome}`), {
    method: 'POST',
    body: parsed.note ? { note: parsed.note } : {},
  });
  if (!result.ok) return failure(result.error, values);
  revalidatePath('/[locale]/[market]/risk', 'layout');
  const t = await getTranslations('admin.risk.done');
  return success(t(outcome === 'approve' ? 'approved' : 'rejected'));
}

export async function approveRiskAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  return review('approve', segment, id, form);
}

export async function rejectRiskAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  return review('reject', segment, id, form);
}
