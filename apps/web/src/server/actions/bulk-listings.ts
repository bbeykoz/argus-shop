'use server';

import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import {
  BULK_ACTIONS,
  bulkIds,
  bulkPrices,
  type BulkAction,
  type PriceChange,
} from '../../lib/bulk-listings';
import { api, type ApiResult } from '../api';
import { failure } from '../form';

export interface BulkResult {
  readonly done: number;
  readonly failed: readonly { readonly id: string; readonly message: string }[];
}

/** Aynı anda en çok istek: sayfadaki 20 ilan API'yi boğmadan biter. */
const PARALLEL = 4;

/** Her ilan kendi ucundan işlenir (yetki, durum ve kota kuralları aynı); biri olmazsa diğerleri sürer. */
async function each<T extends { readonly id: string }>(
  rows: readonly T[],
  task: (row: T) => Promise<ApiResult<unknown>>,
): Promise<BulkResult> {
  const t = await getTranslations('listing.errors');
  let done = 0;
  const failed: { id: string; message: string }[] = [];
  for (let start = 0; start < rows.length; start += PARALLEL) {
    const chunk = rows.slice(start, start + PARALLEL);
    const results = await Promise.all(chunk.map(task));
    for (const [index, result] of results.entries()) {
      if (result.ok) {
        done += 1;
        continue;
      }
      const state = await failure(result.error);
      failed.push({ id: chunk[index]!.id, message: state.message ?? t('notFound') });
    }
  }
  revalidatePath('/[locale]/account/listings', 'page');
  return { done, failed };
}

export async function bulkTransitionAction(
  ids: readonly string[],
  action: BulkAction,
): Promise<BulkResult> {
  if (!BULK_ACTIONS.includes(action)) return { done: 0, failed: [] };
  return each(
    bulkIds(ids).map((id) => ({ id })),
    ({ id }) => api(`/v1/me/listings/${id}/${action}`, { method: 'POST' }),
  );
}

export async function bulkPriceAction(changes: readonly PriceChange[]): Promise<BulkResult> {
  return each(bulkPrices(changes), ({ id, priceMinor }) =>
    api(`/v1/me/listings/${id}`, { method: 'PATCH', body: { priceMinor } }),
  );
}
