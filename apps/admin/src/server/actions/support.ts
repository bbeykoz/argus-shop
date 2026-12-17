'use server';

import type { FormState } from '@argus/bff';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { deskCategory, deskPriority, isTicketOf } from '../../lib/support';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * Destek masası eylemleri. Market ve talep kimliği istemciden gelir: burada biçim denetlenir,
 * yetki API'de (StaffGuard: SUPPORT rolü, 2FA, market; üstlenen görevli) denetlenir.
 */

function target(segment: string, id: string) {
  const market = marketFromSegment(segment);
  return market && isTicketOf(id, market) ? market : undefined;
}

async function invalid(): Promise<FormState> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

function refresh() {
  revalidatePath('/[locale]/[market]/support', 'layout');
}

async function send(
  segment: string,
  id: string,
  path: string,
  method: 'POST' | 'PATCH',
  body: unknown,
  values?: Record<string, string>,
): Promise<FormState | null> {
  const market = target(segment, id);
  if (!market) return invalid();
  const result = await api(adminPath(market, `/support/${id}${path}`), { method, body });
  if (!result.ok) return failure(result.error, values);
  refresh();
  return null;
}

export async function claimTicketAction(segment: string, id: string): Promise<FormState> {
  const t = await getTranslations('admin.support.done');
  return (await send(segment, id, '/claim', 'POST', undefined)) ?? success(t('claimed'));
}

export async function releaseTicketAction(segment: string, id: string): Promise<FormState> {
  const t = await getTranslations('admin.support.done');
  return (await send(segment, id, '/release', 'POST', undefined)) ?? success(t('released'));
}

/** Kullanıcıya yanıt veya iç not (`internal` onay kutusu). */
export async function deskReplyAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const body = String(form.get('body') ?? '');
  const internal = form.get('internal') === 'on';
  const values = { body, ...(internal ? { internal: 'on' } : {}) };
  const failed = await send(segment, id, '/messages', 'POST', { body, internal }, values);
  if (failed) return failed;
  const t = await getTranslations('admin.support.done');
  return success(internal ? t('noted') : t('replied'));
}

export async function deskUpdateAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const priority = deskPriority(form.get('priority'));
  const category = deskCategory(form.get('category'));
  if (!priority && !category) return invalid();
  const failed = await send(segment, id, '', 'PATCH', {
    ...(priority ? { priority } : {}),
    ...(category ? { category } : {}),
  });
  if (failed) return failed;
  const t = await getTranslations('admin.support.done');
  return success(t('updated'));
}

/** Görevli kapatır; isteğe bağlı son yanıt kullanıcıya gider. */
export async function deskCloseAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const body = String(form.get('body') ?? '').trim();
  const failed = await send(segment, id, '/close', 'POST', body ? { body } : {}, { body });
  if (failed) return failed;
  const t = await getTranslations('admin.support.done');
  return success(t('closed'));
}
