'use server';

import type { FormState } from '@argus/bff';
import { decodeId, LOCALES, type Locale } from '@argus/types';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { isUuid } from '../../lib/catalog';
import { ruleBody, type RuleTestResult } from '../../lib/moderation';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * İnceleme, şikâyet ve kural eylemleri. Market ve kimlikler istemciden gelir: burada biçim
 * denetlenir, yetki API'de (StaffGuard: rol, 2FA, market) denetlenir.
 */

async function invalid<T = undefined>(): Promise<FormState<T>> {
  const t = await getTranslations('listing.errors');
  return { status: 'error', message: t('notFound') };
}

function refreshModeration() {
  revalidatePath('/[locale]/[market]/videos', 'page');
  revalidatePath('/[locale]/[market]/moderation', 'layout');
  revalidatePath('/[locale]/[market]/reports', 'page');
}

function target(segment: string, id: string) {
  const market = marketFromSegment(segment);
  return market && isUuid(id) ? market : undefined;
}

export async function approveListingAction(segment: string, id: string): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return invalid();
  const result = await api(adminPath(market, `/listings/${id}/approve`), { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refreshModeration();
  const t = await getTranslations('admin.moderation.decision');
  return success(t('approved'));
}

export async function rejectListingAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return invalid();
  const code = String(form.get('code') ?? '');
  const note = String(form.get('note') ?? '').trim();
  const result = await api(adminPath(market, `/listings/${id}/reject`), {
    method: 'POST',
    body: { code, ...(note ? { note } : {}) },
  });
  if (!result.ok) return failure(result.error, { code, note });
  refreshModeration();
  const t = await getTranslations('admin.moderation.decision');
  return success(t('rejected'));
}

export async function removePhotoAction(
  segment: string,
  id: string,
  photoId: string,
): Promise<FormState> {
  const market = target(segment, id);
  if (!market || !isUuid(photoId)) return invalid();
  const result = await api(adminPath(market, `/listings/${id}/photos/${photoId}`), {
    method: 'DELETE',
  });
  if (!result.ok) return failure(result.error);
  refreshModeration();
  return success();
}

export async function approveVideoAction(segment: string, videoId: string): Promise<FormState> {
  const market = target(segment, videoId);
  if (!market) return invalid();
  const result = await api(adminPath(market, `/listing-videos/${videoId}/approve`), {
    method: 'POST',
  });
  if (!result.ok) return failure(result.error);
  refreshModeration();
  const t = await getTranslations('admin.videos');
  return success(t('approved'));
}

export async function rejectVideoAction(
  segment: string,
  videoId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = target(segment, videoId);
  if (!market) return invalid();
  const code = String(form.get('code') ?? '');
  const note = String(form.get('note') ?? '').trim();
  const result = await api(adminPath(market, `/listing-videos/${videoId}/reject`), {
    method: 'POST',
    body: { code, ...(note ? { note } : {}) },
  });
  if (!result.ok) return failure(result.error, { code, note });
  refreshModeration();
  const t = await getTranslations('admin.videos');
  return success(t('rejected'));
}

export async function resolveReportsAction(
  segment: string,
  id: string,
  decision: 'ACTIONED' | 'DISMISSED',
): Promise<FormState> {
  const market = target(segment, id);
  if (!market || (decision !== 'ACTIONED' && decision !== 'DISMISSED')) return invalid();
  const result = await api<{ resolved: number }>(
    adminPath(market, `/reports/listings/${id}/resolve`),
    { method: 'POST', body: { decision } },
  );
  if (!result.ok) return failure(result.error);
  refreshModeration();
  const t = await getTranslations('admin.reports');
  return success(t('resolved', { count: result.data.resolved }));
}

// --- Mesaj şikâyetleri (MODERATOR, ADR-0029) ---------------------------------------------------

export async function resolveMessageReportAction(
  segment: string,
  id: string,
  decision: 'DISMISS' | 'RESTRICT',
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || decodeId(id)?.market !== market) return invalid();
  if (decision !== 'DISMISS' && decision !== 'RESTRICT') return invalid();
  const result = await api<{ status: string; restrictedUntil: string | null }>(
    adminPath(market, `/message-reports/${encodeURIComponent(id)}/resolve`),
    { method: 'POST', body: { decision } },
  );
  if (!result.ok) return failure(result.error);
  revalidatePath('/[locale]/[market]/message-reports', 'layout');
  const t = await getTranslations('admin.messageReports');
  return success(decision === 'RESTRICT' ? t('restricted') : t('dismissed'));
}

// --- Kurallar (ADMIN) -------------------------------------------------------------------------

function refreshRules() {
  revalidatePath('/[locale]/[market]/rules', 'page');
}

function formValues(form: FormData): Record<string, string> {
  return Object.fromEntries(
    ['term', 'locale', 'action', 'reason', 'wholeWord', 'active'].flatMap((key) => {
      const value = form.get(key);
      return typeof value === 'string' ? [[key, value]] : [];
    }),
  );
}

export async function createRuleAction(
  segment: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market) return invalid();
  const result = await api(adminPath(market, '/moderation/rules'), {
    method: 'POST',
    body: ruleBody(form, 'create'),
  });
  if (!result.ok) return failure(result.error, formValues(form));
  refreshRules();
  const t = await getTranslations('admin.rules');
  return success(t('created'));
}

export async function updateRuleAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return invalid();
  const result = await api(adminPath(market, `/moderation/rules/${id}`), {
    method: 'PATCH',
    body: ruleBody(form, 'update'),
  });
  if (!result.ok) return failure(result.error, formValues(form));
  refreshRules();
  const t = await getTranslations('admin.rules');
  return success(t('saved'));
}

export async function deleteRuleAction(segment: string, id: string): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return invalid();
  const result = await api(adminPath(market, `/moderation/rules/${id}`), { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refreshRules();
  const t = await getTranslations('admin.rules');
  return success(t('deleted'));
}

/** Kuralları bir metinde dener; metin kaydedilmez. */
export async function testRulesAction(
  segment: string,
  _state: FormState<RuleTestResult>,
  form: FormData,
): Promise<FormState<RuleTestResult>> {
  const market = marketFromSegment(segment);
  if (!market) return invalid();
  const text = String(form.get('text') ?? '');
  const requested = String(form.get('locale') ?? '');
  const locale: Locale = (LOCALES as readonly string[]).includes(requested)
    ? (requested as Locale)
    : 'tr';
  const result = await api<RuleTestResult>(adminPath(market, '/moderation/rules/test'), {
    method: 'POST',
    body: { text, locale },
  });
  if (!result.ok) return failure(result.error, { text, locale });
  return { status: 'success', data: result.data, values: { text, locale } };
}
