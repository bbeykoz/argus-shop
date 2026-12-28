'use server';

import type { FormState } from '@argus/bff';
import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { isUuid } from '../../lib/listing-api';
import { readAddress } from '../address-form';
import { api } from '../api';
import { failure, success } from '../form';

/** Adres defteri işlemleri (Hesabım › Adreslerim, ADR-0126). */

const refresh = () => revalidatePath('/[locale]/account/addresses', 'page');

async function invalid(): Promise<FormState> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

export async function saveAddressAction(id: string | null, form: FormData): Promise<FormState> {
  if (id !== null && !isUuid(id)) return invalid();
  const { values, address } = readAddress(form);
  const label = String(form.get('label') ?? '').trim();
  const isDefault = form.get('isDefault') === '1';
  const result = await api(id ? `/v1/me/addresses/${id}` : '/v1/me/addresses', {
    method: id ? 'PUT' : 'POST',
    body: { label, address, ...(isDefault ? { isDefault } : {}) },
  });
  if (!result.ok) {
    return failure(result.error, { ...values, label, isDefault: isDefault ? '1' : '' });
  }
  refresh();
  return success();
}

export async function defaultAddressAction(id: string): Promise<FormState> {
  if (!isUuid(id)) return invalid();
  const result = await api(`/v1/me/addresses/${id}/default`, { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refresh();
  return success();
}

export async function deleteAddressAction(id: string): Promise<FormState> {
  if (!isUuid(id)) return invalid();
  const result = await api(`/v1/me/addresses/${id}`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refresh();
  return success();
}
