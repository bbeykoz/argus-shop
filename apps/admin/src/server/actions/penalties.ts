'use server';

import type { FormState } from '@argus/bff';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import {
  DSA_PENALTY_FIELDS,
  isUuid,
  parseAppealDecision,
  parseDsaResolve,
  parsePenaltyForm,
  parseRevokeNote,
  type FieldCode,
} from '../../lib/penalties';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * Yaptırım, itiraz ve DSA kararları (MODERATOR, ADR-0048). Market ve kimlikler istemciden gelir:
 * burada biçim denetlenir, yetki ve kurallar API'de (StaffGuard, 2FA, market; itirazı yaptırımı
 * veren görevli karara bağlayamaz).
 */
async function invalid(
  namespace: 'admin.penalties' | 'admin.appeals' | 'admin.dsa',
  fields: Readonly<Record<string, FieldCode>>,
  values: Record<string, string>,
): Promise<FormState> {
  const tv = await getTranslations('web.validation');
  const t = await getTranslations(namespace);
  return {
    status: 'error',
    message: t('invalid'),
    fields: Object.fromEntries(Object.entries(fields).map(([k, code]) => [k, tv(code)])),
    values,
  };
}

async function notFound(): Promise<FormState> {
  const t = await getTranslations('penalties.errors');
  return { status: 'error', message: t('notFound') };
}

const valuesOf = (form: FormData, names: readonly string[]) =>
  Object.fromEntries(names.map((n) => [n, String(form.get(n) ?? '')]));

export async function applyPenaltyAction(
  segment: string,
  userId: string,
  maxDays: number,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || !isUuid(userId)) return notFound();
  const values = valuesOf(form, ['level', 'reason', 'days', 'statement', 'listingId']);
  const parsed = parsePenaltyForm(form, maxDays);
  if (!parsed.ok) return invalid('admin.penalties', parsed.fields, values);
  const result = await api(adminPath(market, `/users/${userId}/penalties`), {
    method: 'POST',
    body: parsed.value,
  });
  if (!result.ok) return failure(result.error, values);
  revalidatePath('/[locale]/[market]/users/[id]/penalties', 'page');
  const t = await getTranslations('admin.penalties');
  return success(t('applied'));
}

export async function revokePenaltyAction(
  segment: string,
  penaltyId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || !isUuid(penaltyId)) return notFound();
  const values = valuesOf(form, ['note']);
  const parsed = parseRevokeNote(form);
  if (!parsed.ok) return invalid('admin.penalties', parsed.fields, values);
  const result = await api(adminPath(market, `/penalties/${penaltyId}/revoke`), {
    method: 'POST',
    body: { note: parsed.value },
  });
  if (!result.ok) return failure(result.error, values);
  revalidatePath('/[locale]/[market]/users/[id]/penalties', 'page');
  const t = await getTranslations('admin.penalties');
  return success(t('revoked'));
}

export async function decideAppealAction(
  segment: string,
  appealId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || !isUuid(appealId)) return notFound();
  const values = valuesOf(form, ['outcome', 'note']);
  const parsed = parseAppealDecision(form);
  if (!parsed.ok) return invalid('admin.appeals', parsed.fields, values);
  const result = await api(adminPath(market, `/penalty-appeals/${appealId}/decide`), {
    method: 'POST',
    body: parsed.value,
  });
  if (!result.ok) return failure(result.error, values);
  revalidatePath('/[locale]/[market]/penalty-appeals', 'layout');
  const t = await getTranslations('admin.appeals');
  return success(t('decided'));
}

export async function resolveDsaAction(
  segment: string,
  noticeId: string,
  maxDays: number,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || !isUuid(noticeId)) {
    const t = await getTranslations('dsa.errors');
    return { status: 'error', message: t('closed') };
  }
  const values = valuesOf(form, [
    'decision',
    'rejectCode',
    'note',
    'withPenalty',
    ...DSA_PENALTY_FIELDS.map((name) => `penalty.${name}`),
  ]);
  const parsed = parseDsaResolve(form, maxDays);
  if (!parsed.ok) return invalid('admin.dsa', parsed.fields, values);
  const result = await api(adminPath(market, `/dsa-notices/${noticeId}/resolve`), {
    method: 'POST',
    body: parsed.value,
  });
  if (!result.ok) return failure(result.error, values);
  revalidatePath('/[locale]/[market]/dsa-notices', 'layout');
  if (parsed.value.penalty) revalidatePath('/[locale]/[market]/users/[id]/penalties', 'page');
  const t = await getTranslations('admin.dsa');
  return success(t('resolved'));
}
