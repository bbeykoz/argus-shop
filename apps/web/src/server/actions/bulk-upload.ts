'use server';

import type { FormState } from '@argus/bff';
import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import type { BulkUploadResult, BulkUploadTarget } from '../../lib/bulk-upload';
import { isUuid } from '../../lib/listing-api';
import {
  PRICE_SCOPES,
  type PriceScope,
  type PriceSheetFile,
  type PriceSheetResult,
  type SheetFile,
} from '../../lib/price-sheet';
import { api } from '../api';
import { failure, success } from '../form';
import { fileField } from '../upload';

async function notFound<T>(): Promise<FormState<T>> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

/** Kategorinin boş Excel şablonu (ADR-0139). */
export async function bulkTemplateAction(categoryId: string): Promise<FormState<SheetFile>> {
  if (!isUuid(categoryId)) return notFound();
  const result = await api<SheetFile>(`/v1/me/bulk-upload/template?category=${categoryId}`);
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

/** Satıcının ürünleri, güncel fiyat ve adetleriyle (ADR-0151). */
export async function priceSheetAction(
  scope: PriceScope,
  after: number,
): Promise<FormState<PriceSheetFile>> {
  if (!PRICE_SCOPES.includes(scope) || !Number.isSafeInteger(after)) return notFound();
  const result = await api<PriceSheetFile>(`/v1/me/price-sheet?scope=${scope}&after=${after}`);
  return result.ok ? success(undefined, result.data) : failure(result.error);
}

/** Dosyadaki değişiklikleri gösterir; `commit` ise uygular. */
export async function priceSheetRunAction(
  { commit, large }: { readonly commit: boolean; readonly large: boolean },
  form: FormData,
): Promise<FormState<PriceSheetResult>> {
  const file = fileField(form, 'file');
  if (!file) {
    const t = await getTranslations('listing.errors');
    return { status: 'error', message: t('bulkUnreadable') };
  }
  const result = await api<PriceSheetResult>(
    `/v1/me/price-sheet?commit=${commit ? 1 : 0}&large=${large ? 1 : 0}`,
    { method: 'POST', body: new Uint8Array(await file.arrayBuffer()) },
  );
  if (!result.ok) return failure(result.error);
  if (commit) revalidatePath('/[locale]/account/listings', 'page');
  return success(undefined, result.data);
}
