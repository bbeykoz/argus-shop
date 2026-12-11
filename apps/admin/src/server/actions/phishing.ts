'use server';

import type { FormState } from '@argus/bff';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import type { FieldCode } from '../../lib/penalties';
import { isUuid } from '../../lib/penalties';
import { parseAddDomain, parseDecision, parseTakedown } from '../../lib/phishing';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * Şüpheli alan adı işlemleri (RISK, ADR-0049). Market ve kimlik istemciden gelir: burada biçim
 * denetlenir, yetki ve kurallar API'de (StaffGuard, 2FA, market).
 */
async function invalid(
  fields: Readonly<Record<string, FieldCode>>,
  values: Record<string, string>,
): Promise<FormState> {
  const tv = await getTranslations('web.validation');
  const t = await getTranslations('admin.phishing');
  return {
    status: 'error',
    message: t('invalid'),
    fields: Object.fromEntries(Object.entries(fields).map(([k, code]) => [k, tv(code)])),
    values,
  };
}

async function notFound(): Promise<FormState> {
  const t = await getTranslations('safety.errors');
  return { status: 'error', message: t('notFound') };
}

const valuesOf = (form: FormData, names: readonly string[]) =>
  Object.fromEntries(names.map((n) => [n, String(form.get(n) ?? '')]));

const PAGES = '/[locale]/[market]/phishing';

export async function addPhishingDomainAction(
  segment: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market) return notFound();
  const values = valuesOf(form, ['domain', 'note', 'confirm']);
  const parsed = parseAddDomain(form);
  if (!parsed.ok) return invalid(parsed.fields, values);
  const result = await api(adminPath(market, '/phishing-domains'), {
    method: 'POST',
    body: parsed.value,
  });
  if (!result.ok) return failure(result.error, values);
  revalidatePath(PAGES, 'layout');
  const t = await getTranslations('admin.phishing');
  return success(t('added'));
}

export async function decidePhishingAction(
  segment: string,
  domainId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || !isUuid(domainId)) return notFound();
  const values = valuesOf(form, ['decision', 'note']);
  const parsed = parseDecision(form);
  if (!parsed.ok) return invalid(parsed.fields, values);
  const result = await api(adminPath(market, `/phishing-domains/${domainId}/decide`), {
    method: 'POST',
    body: parsed.value,
  });
  if (!result.ok) return failure(result.error, values);
  revalidatePath(PAGES, 'layout');
  const t = await getTranslations('admin.phishing');
  return success(t('decided'));
}

export async function takedownPhishingAction(
  segment: string,
  domainId: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || !isUuid(domainId)) return notFound();
  const values = valuesOf(form, ['status', 'note']);
  const parsed = parseTakedown(form);
  if (!parsed.ok) return invalid(parsed.fields, values);
  const result = await api(adminPath(market, `/phishing-domains/${domainId}/takedown`), {
    method: 'POST',
    body: parsed.value,
  });
  if (!result.ok) return failure(result.error, values);
  revalidatePath(PAGES, 'layout');
  const t = await getTranslations('admin.phishing');
  return success(t('takedownSaved'));
}
