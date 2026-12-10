'use server';

import type { FormState } from '@argus/bff';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { isDisputeOf, parseDecisionForm } from '../../lib/disputes';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * Hakem eylemleri. Market ve sipariş kimliği istemciden gelir: burada biçim denetlenir, yetki
 * API'de (StaffGuard: ARBITER rolü, 2FA, market; üstlenen hakem) denetlenir.
 */

function target(segment: string, id: string) {
  const market = marketFromSegment(segment);
  return market && isDisputeOf(id, market) ? market : undefined;
}

async function invalid(): Promise<FormState> {
  const t = await getTranslations('dispute.errors');
  return { status: 'error', message: t('notFound') };
}

function refresh() {
  revalidatePath('/[locale]/[market]/disputes', 'layout');
}

async function post(segment: string, id: string, path: string) {
  const market = target(segment, id);
  if (!market) return invalid();
  const result = await api(adminPath(market, `/disputes/${id}${path}`), { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refresh();
  return null;
}

export async function claimDisputeAction(segment: string, id: string): Promise<FormState> {
  const t = await getTranslations('admin.disputes.done');
  return (await post(segment, id, '/claim')) ?? success(t('claimed'));
}

export async function releaseDisputeAction(segment: string, id: string): Promise<FormState> {
  const t = await getTranslations('admin.disputes.done');
  return (await post(segment, id, '/release')) ?? success(t('released'));
}

export async function decideDisputeAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return invalid();
  const values = {
    outcome: String(form.get('outcome') ?? ''),
    refund: String(form.get('refund') ?? ''),
    reason: String(form.get('reason') ?? ''),
  };
  const parsed = parseDecisionForm(form);
  if (!parsed.ok) {
    const t = await getTranslations('web.validation');
    const fields = Object.fromEntries(
      Object.entries(parsed.fields).map(([field, code]) => [field, t(code)]),
    );
    const ta = await getTranslations('admin.disputes');
    return { status: 'error', message: ta('invalid'), fields, values };
  }
  const result = await api(adminPath(market, `/disputes/${id}/decision`), {
    method: 'POST',
    body: parsed.body,
  });
  if (!result.ok) return failure(result.error, values);
  refresh();
  const t = await getTranslations('admin.disputes.done');
  return success(t('decided'));
}
