'use server';

import type { FormState } from '@argus/bff';
import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import type { BulkUploadResult, BulkUploadTarget } from '../../lib/bulk-upload';
import { isUuid } from '../../lib/listing-api';
import { api } from '../api';
import { failure, success } from '../form';
import { fileField } from '../upload';

export interface BulkTemplate {
  readonly name: string;
  /** Excel dosyası, base64. */
  readonly file: string;
}

async function notFound<T>(): Promise<FormState<T>> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

/** Kategorinin boş Excel şablonu (ADR-0139). */
export async function bulkTemplateAction(categoryId: string): Promise<FormState<BulkTemplate>> {
  if (!isUuid(categoryId)) return notFound();
  const result = await api<BulkTemplate>(`/v1/me/bulk-upload/template?category=${categoryId}`);
  return result.ok ? success(undefined, result.data) : failure(result.error);
}

/** Dosyayı denetler; `commit` ise hatasız ürünleri taslak yapar. Kuralların tamamı API'dedir. */
export async function bulkUploadAction(
  target: BulkUploadTarget,
  commit: boolean,
  form: FormData,
): Promise<FormState<BulkUploadResult>> {
  const file = fileField(form, 'file');
  if (!file) {
    const t = await getTranslations('listing.errors');
    return { status: 'error', message: t('bulkUnreadable') };
  }
  const query = new URLSearchParams({
    category: target.categoryId,
    place: target.placeId,
    parcel: target.parcelSize,
    payer: target.shippingPayer,
    commit: commit ? '1' : '0',
  });
  const result = await api<BulkUploadResult>(`/v1/me/bulk-upload?${query}`, {
    method: 'POST',
    body: new Uint8Array(await file.arrayBuffer()),
  });
  if (!result.ok) return failure(result.error);
  if (commit) revalidatePath('/[locale]/account/listings', 'page');
  return success(undefined, result.data);
}
