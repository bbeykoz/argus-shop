'use server';

import type { FormState } from '@argus/bff';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { marketFromSegment } from '../../lib/staff';
import { isUserId, parseRejectNote, parseRolesForm } from '../../lib/users';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * Personel rolleri ve kurumsal belge kararları (ADR-0052). Market ve kimlik istemciden gelir:
 * burada biçim denetlenir; yetki ve kurallar API'de (StaffGuard, 2FA, market; kendi rolünü
 * değiştirememe, 2FA'sız hesaba rol verilmemesi).
 */
async function notFound(): Promise<FormState> {
  const t = await getTranslations('common.errors');
  return { status: 'error', message: t('notFound') };
}

export async function saveRolesAction(
  segment: string,
  userId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || !isUserId(userId)) return notFound();
  const parsed = parseRolesForm(form);
  if (!parsed.ok) {
    const t = await getTranslations('staff.errors');
    return { status: 'error', message: t(parsed.code) };
  }
  const result = await api(adminPath(market, `/users/${userId}/roles`), {
    method: 'PUT',
    body: { roles: parsed.roles, markets: parsed.markets },
  });
  if (!result.ok) return failure(result.error);
  revalidatePath('/[locale]/[market]/users', 'layout');
  const t = await getTranslations('admin.users.roles');
  return success(t('saved'));
}

export async function approveBusinessAction(segment: string, userId: string): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || !isUserId(userId)) return notFound();
  const result = await api(adminPath(market, `/business-reviews/${userId}/approve`), {
    method: 'POST',
  });
  if (!result.ok) return failure(result.error);
  revalidatePath('/[locale]/[market]/business-reviews', 'layout');
  const t = await getTranslations('admin.businessReviews.done');
  return success(t('approved'));
}

export async function rejectBusinessAction(
  segment: string,
  userId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || !isUserId(userId)) return notFound();
  const values = { note: String(form.get('note') ?? '') };
  const parsed = parseRejectNote(form);
  if (!parsed.ok) {
    const tv = await getTranslations('web.validation');
    const t = await getTranslations('admin.businessReviews');
    return { status: 'error', message: t('invalid'), fields: { note: tv(parsed.code) }, values };
  }
  const result = await api(adminPath(market, `/business-reviews/${userId}/reject`), {
    method: 'POST',
    body: { note: parsed.note },
  });
  if (!result.ok) return failure(result.error, values);
  revalidatePath('/[locale]/[market]/business-reviews', 'layout');
  const t = await getTranslations('admin.businessReviews.done');
  return success(t('rejected'));
}
