'use server';

import { getTranslations } from 'next-intl/server';
import type { FormState } from '@argus/bff';
import { addressFieldErrors } from '../../lib/disputes';
import { PUBLIC_ID } from '../../lib/orders';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';
import { fileField, uploadFile } from '../upload';

/**
 * Uyuşmazlık işlemleri (Faz 7g; API ADR-0044/0045/0046). Kanıt dosyaları seçilince tek tek
 * yüklenir (Server Action gövde sınırı); başvuruda yalnızca anahtarları gider.
 */

const UPLOAD_KEY = /^[\w/.-]{8,300}$/;
const ADDRESS_FIELDS = ['fullName', 'phone', 'placeId', 'neighborhood', 'line', 'postalCode'];

async function invalid<T>(): Promise<FormState<T>> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
const uploadKeys = (form: FormData) =>
  form
    .getAll('uploadKey')
    .map(String)
    .filter((key) => UPLOAD_KEY.test(key));

async function post(
  id: string,
  path: string,
  body?: Record<string, unknown>,
  values?: Record<string, string>,
): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const result = await api(`/v1/orders/${id}/dispute${path}`, {
    method: 'POST',
    ...(body ? { body } : {}),
  });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  return success();
}

/** Tek kanıt dosyası (görsel veya video) geçici alana yüklenir; anahtarı döner. */
export async function uploadEvidenceAction(
  id: string,
  form: FormData,
): Promise<FormState<{ key: string }>> {
  if (!PUBLIC_ID.test(id)) return invalid();
  const file = fileField(form, 'file');
  if (!file) {
    const t = await getTranslations('web.validation');
    return { status: 'error', message: t('invalid_type') };
  }
  const uploaded = await uploadFile(`/v1/orders/${id}/dispute/uploads`, file);
  return uploaded.ok ? success(undefined, uploaded.data) : failure(uploaded.error);
}

/** Alıcı sorun bildirir: sebep, açıklama, kanıtlar. Onay süresi durur. */
export async function openDisputeAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const reason = text(form, 'reason');
  const description = text(form, 'description');
  return post(
    id,
    '',
    { reason, description, uploadKeys: uploadKeys(form) },
    { reason, description },
  );
}

/**
 * Satıcı talebi kabul eder. Ürün geri gelecekse iade adresi zorunlu; alıcı ürünü platform
 * gönderi koduyla bu adrese yollar (ADR-0045).
 */
export async function acceptDisputeAction(
  id: string,
  needsReturn: boolean,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!needsReturn) return post(id, '/accept', {});
  const values = Object.fromEntries(
    ADDRESS_FIELDS.map((f) => [`address.${f}`, text(form, `address.${f}`)]),
  );
  const returnAddress: Record<string, string> = { kind: 'ADDRESS' };
  for (const field of ADDRESS_FIELDS) {
    const value = values[`address.${field}`];
    if (value) returnAddress[field] = value;
  }
  const state = await post(id, '/accept', { returnAddress }, values);
  return state.status === 'error' ? { ...state, fields: addressFieldErrors(state.fields) } : state;
}

/** Satıcı talebe itiraz eder: açıklama ve en az bir kanıt; uyuşmazlık hakeme geçer. */
export async function contestDisputeAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const statement = text(form, 'statement');
  return post(id, '/contest', { statement, uploadKeys: uploadKeys(form) }, { statement });
}

/** Alıcı talebini geri çeker: sipariş kaldığı yerden sürer. */
export async function withdrawDisputeAction(id: string): Promise<FormState> {
  return post(id, '/withdraw');
}

/** Alıcı iade için platform gönderi kodu alır. */
export async function shipReturnAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const carrier = text(form, 'carrier');
  return post(id, '/return', { carrier }, { carrier });
}

/** Satıcı iadeyi beklenen durumda aldı: alıcıya iade yapılır. */
export async function returnReceivedAction(id: string): Promise<FormState> {
  return post(id, '/return/received');
}

/** Satıcı iadeyi beklenen durumda almadı: açıklama ve kanıtla hakeme geçer. */
export async function rejectReturnAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const statement = text(form, 'statement');
  return post(id, '/return/rejected', { statement, uploadKeys: uploadKeys(form) }, { statement });
}

/** Taraf hakem kararına bir kez itiraz eder; başka bir hakem inceler. */
export async function appealDisputeAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const statement = text(form, 'statement');
  return post(id, '/appeal', { statement }, { statement });
}
