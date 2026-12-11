'use server';

import { getTranslations } from 'next-intl/server';
import { text, type FormState } from '@argus/bff';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';
import { fileField, uploadFile } from '../upload';

export async function verifyIdentityAction(_: FormState, form: FormData): Promise<FormState> {
  const values = {
    nationalId: text(form, 'nationalId') ?? '',
    firstName: text(form, 'firstName') ?? '',
    lastName: text(form, 'lastName') ?? '',
  };
  const result = await api('/v1/me/kyc/identity', {
    method: 'POST',
    // Doğum tarihi yalnızca sorguda kullanılır; formda geri gösterilmez.
    body: { ...values, birthDate: text(form, 'birthDate') ?? '' },
  });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  const t = await getTranslations('web.verification.identity');
  return success(t('verified'));
}

export async function addBankAccountAction(_: FormState, form: FormData): Promise<FormState> {
  const values = { iban: text(form, 'iban') ?? '', holderName: text(form, 'holderName') ?? '' };
  const result = await api('/v1/me/bank-accounts', { method: 'POST', body: values });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  const t = await getTranslations('web.verification.bank');
  return success(t('added'));
}

export async function removeBankAccountAction(id: string): Promise<void> {
  await api(`/v1/me/bank-accounts/${encodeURIComponent(id)}`, { method: 'DELETE' });
  refreshPages();
}

const BUSINESS_FIELDS = [
  'taxIdType',
  'taxId',
  'legalName',
  'taxOffice',
  'vatNumber',
  'addressLine',
  'city',
  'district',
  'postalCode',
  'invoiceEmail',
] as const;

export async function saveBusinessAction(_: FormState, form: FormData): Promise<FormState> {
  const values: Record<string, string> = {};
  for (const field of BUSINESS_FIELDS) {
    const value = text(form, field);
    if (value !== undefined) values[field] = value;
  }
  const result = await api('/v1/me/business', { method: 'PUT', body: values });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  const t = await getTranslations('web.verification.business');
  return success(t('saved'));
}

export async function submitBusinessAction(_: FormState, form: FormData): Promise<FormState> {
  const file = fileField(form, 'document');
  if (!file) {
    const t = await getTranslations('web.validation');
    return { status: 'error', fields: { document: t('invalid_type') } };
  }
  const upload = await uploadFile('/v1/me/business/documents/upload-url', file);
  if (!upload.ok) return failure(upload.error);
  const result = await api('/v1/me/business/submit', {
    method: 'POST',
    body: { documentKeys: [upload.data.key] },
  });
  if (!result.ok) return failure(result.error);
  refreshPages();
  const t = await getTranslations('web.verification.business');
  return success(t('submitted'));
}

/** Güvenli ödemeyle satış: ödeme kuruluşunda satıcı (alt üye işyeri) kaydı; IBAN değişince günceller. */
export async function sellerAccountAction(): Promise<FormState> {
  const result = await api('/v1/me/seller-account', { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  const t = await getTranslations('web.verification.seller');
  return success(t('saved'));
}

const TAX_FIELDS = ['birthDate', 'line', 'city', 'postalCode', 'country'] as const;

/** DAC7 vergi bilgileri (ADR-0054): doğum tarihi yalnızca kimlikten çıkarılamıyorsa gönderilir. */
export async function saveTaxInfoAction(_: FormState, form: FormData): Promise<FormState> {
  const values: Record<string, string> = {};
  for (const field of TAX_FIELDS) {
    const value = text(form, field);
    if (value) values[field] = value;
  }
  const result = await api('/v1/me/tax-info', { method: 'PUT', body: values });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  const t = await getTranslations('web.verification.taxInfo');
  return success(t('saved'));
}
