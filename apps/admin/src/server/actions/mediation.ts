'use server';

import type { FormState } from '@argus/bff';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { isOrderOf, type AccountDetails } from '../../lib/mediation';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * Aracılı devir eylemleri. Market ve sipariş kimliği istemciden gelir: burada biçim denetlenir,
 * yetki API'de (StaffGuard: SUPPORT rolü, 2FA, market; üstlenen görevli) denetlenir.
 */

function target(segment: string, id: string) {
  const market = marketFromSegment(segment);
  return market && isOrderOf(id, market) ? market : undefined;
}

async function invalid<T = undefined>(): Promise<FormState<T>> {
  const t = await getTranslations('payment.errors');
  return { status: 'error', message: t('orderNotFound') };
}

function refresh() {
  revalidatePath('/[locale]/[market]/mediation', 'layout');
}

async function post(segment: string, id: string, path: string, body?: unknown) {
  const market = target(segment, id);
  if (!market) return invalid();
  const result = await api(adminPath(market, `/mediation/${id}${path}`), {
    method: 'POST',
    ...(body === undefined ? {} : { body }),
  });
  if (!result.ok) return failure(result.error);
  refresh();
  return null;
}

export async function claimOrderAction(segment: string, id: string): Promise<FormState> {
  const t = await getTranslations('admin.mediation.done');
  return (await post(segment, id, '/claim')) ?? success(t('claimed'));
}

export async function releaseOrderAction(segment: string, id: string): Promise<FormState> {
  const t = await getTranslations('admin.mediation.done');
  return (await post(segment, id, '/release')) ?? success(t('released'));
}

export async function verifyOrderAction(segment: string, id: string): Promise<FormState> {
  const t = await getTranslations('admin.mediation.done');
  return (await post(segment, id, '/verify')) ?? success(t('verified'));
}

export async function rejectOrderAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const reason = String(form.get('reason') ?? '').trim();
  const market = target(segment, id);
  if (!market) return invalid();
  const result = await api(adminPath(market, `/mediation/${id}/reject`), {
    method: 'POST',
    body: { reason },
  });
  if (!result.ok) return failure(result.error, { reason });
  refresh();
  const t = await getTranslations('admin.mediation.done');
  return success(t('rejected'));
}

export async function sendMessageAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const text = String(form.get('text') ?? '');
  const market = target(segment, id);
  if (!market) return invalid();
  const result = await api(adminPath(market, `/mediation/${id}/messages`), {
    method: 'POST',
    body: { text },
  });
  if (!result.ok) return failure(result.error, { text });
  refresh();
  return success();
}

/** Hesap bilgileri: her çağrı API'de erişim ve denetim kaydına yazılır; önbelleğe alınmaz. */
export async function revealAccountAction(
  segment: string,
  id: string,
): Promise<FormState<AccountDetails>> {
  const market = target(segment, id);
  if (!market) return invalid();
  const result = await api<{ account: AccountDetails }>(
    adminPath(market, `/mediation/${id}/account`),
  );
  if (!result.ok) return failure(result.error);
  return success(undefined, result.data.account);
}
