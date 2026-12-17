'use server';

import type { FormState } from '@argus/bff';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { fieldOfIssue, SETTING_ISSUE_CODES } from '../../lib/settings';
import { marketFromSegment } from '../../lib/staff';
import { api, type ApiError } from '../api';
import { success } from '../form';
import { adminPath } from '../moderation';

/**
 * Market ayarı eylemleri (ADR-0064). Yetki (ADMIN, 2FA, market) ve değerler API'de denetlenir;
 * burada yalnızca gerekçe ve JSON biçimi.
 */

function refresh() {
  revalidatePath('/[locale]/[market]/settings', 'layout');
}

async function reasonOf(form: FormData): Promise<string | FormState> {
  const reason = String(form.get('reason') ?? '').trim();
  if (reason.length >= 3 && reason.length <= 500) return reason;
  const t = await getTranslations('admin.settings');
  return {
    status: 'error',
    message: t('reasonRequired'),
    fields: { reason: t('reasonRequired') },
    values: { reason },
  };
}

/** API alan hatalarını ekrandaki alan yoluna ve isteğin dilinde mesaja çevirir. */
async function apiFailure(error: ApiError, section: string, reason: string): Promise<FormState> {
  const t = await getTranslations('admin.settings');
  const fields: Record<string, string> = {};
  for (const issue of error.fields ?? []) {
    const field = fieldOfIssue(issue.field, section) ?? section;
    const code = (SETTING_ISSUE_CODES as readonly string[]).includes(issue.code)
      ? (issue.code as (typeof SETTING_ISSUE_CODES)[number])
      : 'default';
    fields[field] ??= t(`issues.${code}`);
  }
  return { status: 'error', message: error.message, fields, values: { reason } };
}

async function invalidMarket(): Promise<FormState> {
  const t = await getTranslations('admin.settings');
  return { status: 'error', message: t('invalidRequest') };
}

export async function saveSettingsAction(
  segment: string,
  section: string,
  version: number,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market) return invalidMarket();
  const reason = await reasonOf(form);
  if (typeof reason !== 'string') return reason;
  let value: unknown;
  try {
    value = JSON.parse(String(form.get('value') ?? ''));
  } catch {
    return invalidMarket();
  }
  const result = await api(adminPath(market, `/settings/${encodeURIComponent(section)}`), {
    method: 'PUT',
    body: { value, version, reason },
  });
  if (!result.ok) return apiFailure(result.error, section, reason);
  refresh();
  const t = await getTranslations('admin.settings');
  return success(t('saved'));
}

export async function resetSettingsAction(
  segment: string,
  section: string,
  version: number,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market) return invalidMarket();
  const reason = await reasonOf(form);
  if (typeof reason !== 'string') return reason;
  const result = await api(adminPath(market, `/settings/${encodeURIComponent(section)}/reset`), {
    method: 'POST',
    body: { version, reason },
  });
  if (!result.ok) return apiFailure(result.error, section, reason);
  refresh();
  const t = await getTranslations('admin.settings');
  return success(t('resetDone'));
}

export async function revertSettingAction(
  segment: string,
  change: { readonly id: string; readonly section: string },
  version: number,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market) return invalidMarket();
  const reason = await reasonOf(form);
  if (typeof reason !== 'string') return reason;
  const result = await api(
    adminPath(market, `/settings/changes/${encodeURIComponent(change.id)}/revert`),
    { method: 'POST', body: { version, reason } },
  );
  if (!result.ok) return apiFailure(result.error, change.section, reason);
  refresh();
  const t = await getTranslations('admin.settings');
  return success(t('reverted'));
}
