'use server';

import type { FormState } from '@argus/bff';
import type { Locale } from '@argus/types';
import { revalidatePath } from 'next/cache';
import { getLocale, getTranslations } from 'next-intl/server';
import { redirect } from '../../i18n/navigation';
import { isCampaignOf, parseCampaign, parseCreative } from '../../lib/ads';
import type { FieldCode } from '../../lib/penalties';
import { marketFromSegment, marketSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';
import { fileField, uploadFile } from '../upload';

/**
 * Reklam kampanyası işlemleri (ADMIN, ADR-0059). Market ve kimlik biçimi burada denetlenir;
 * yetki, yer kuralları (yalnızca doğrudan yerler), görsel boyutu ve hedef adres API'de.
 */
const CAMPAIGN_FIELDS = [
  'name',
  'advertiser',
  'payer',
  'contractRef',
  'startDay',
  'endDay',
  'weight',
  'impressionCap',
  'categoryKeys',
] as const;
const CREATIVE_FIELDS = ['format', 'locale', 'alt', 'targetUrl'] as const;

const valuesOf = (form: FormData, names: readonly string[]) =>
  Object.fromEntries(names.map((n) => [n, String(form.get(n) ?? '')]));

async function invalid(
  fields: Readonly<Record<string, FieldCode>>,
  values: Record<string, string>,
): Promise<FormState> {
  const tv = await getTranslations('web.validation');
  const t = await getTranslations('admin.ads');
  return {
    status: 'error',
    message: t('invalid'),
    fields: Object.fromEntries(Object.entries(fields).map(([k, code]) => [k, tv(code)])),
    values,
  };
}

async function notFound(): Promise<FormState> {
  const t = await getTranslations('common.errors');
  return { status: 'error', message: t('notFound') };
}

function target(segment: string, id: string) {
  const market = marketFromSegment(segment);
  return market && isCampaignOf(id, market) ? market : null;
}

const refresh = () => revalidatePath('/[locale]/[market]/ads', 'layout');

export async function createCampaignAction(
  segment: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market) return notFound();
  const values = valuesOf(form, CAMPAIGN_FIELDS);
  const parsed = parseCampaign(form);
  if (!parsed.ok) return invalid(parsed.fields, values);
  const result = await api<{ id: string }>(adminPath(market, '/ads/campaigns'), {
    method: 'POST',
    body: parsed.value,
  });
  if (!result.ok) return failure(result.error, values);
  refresh();
  return redirect({
    href: `/${marketSegment(market)}/ads/${result.data.id}`,
    locale: (await getLocale()) as Locale,
  });
}

export async function updateCampaignAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return notFound();
  const values = valuesOf(form, CAMPAIGN_FIELDS);
  const parsed = parseCampaign(form);
  if (!parsed.ok) return invalid(parsed.fields, values);
  const result = await api(adminPath(market, `/ads/campaigns/${id}`), {
    method: 'PUT',
    body: parsed.value,
  });
  if (!result.ok) return failure(result.error, values);
  refresh();
  const t = await getTranslations('admin.ads');
  return success(t('form.saved'));
}

export async function setCampaignStatusAction(
  segment: string,
  id: string,
  status: 'ACTIVE' | 'PAUSED' | 'ARCHIVED',
): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return notFound();
  const result = await api(adminPath(market, `/ads/campaigns/${id}/status`), {
    method: 'POST',
    body: { status },
  });
  if (!result.ok) return failure(result.error);
  refresh();
  const t = await getTranslations('admin.ads');
  return success(t('statusSaved'));
}

export async function addCreativeAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return notFound();
  const values = valuesOf(form, CREATIVE_FIELDS);
  const parsed = parseCreative(form);
  const file = fileField(form, 'file');
  if (!parsed.ok || !file) {
    return invalid(
      { ...(parsed.ok ? {} : parsed.fields), ...(file ? {} : { file: 'too_small' }) },
      values,
    );
  }
  const base = adminPath(market, `/ads/campaigns/${id}/creatives`);
  const upload = await uploadFile(`${base}/upload-url`, file);
  if (!upload.ok) return failure(upload.error, values);
  const result = await api(base, {
    method: 'POST',
    body: { ...parsed.value, key: upload.data.key },
  });
  if (!result.ok) return failure(result.error, values);
  refresh();
  const t = await getTranslations('admin.ads');
  return success(t('creative.added'));
}

export async function removeCreativeAction(
  segment: string,
  id: string,
  creativeId: string,
): Promise<FormState> {
  const market = target(segment, id);
  if (!market || !isCampaignOf(creativeId, market)) return notFound();
  const result = await api(adminPath(market, `/ads/campaigns/${id}/creatives/${creativeId}`), {
    method: 'DELETE',
  });
  if (!result.ok) return failure(result.error);
  refresh();
  const t = await getTranslations('admin.ads');
  return success(t('creative.removed'));
}
