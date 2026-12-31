'use server';

import type { FormState } from '@argus/bff';
import type { GarageReminder } from '@argus/config';
import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { isUuid } from '../../lib/listing-api';
import { api } from '../api';
import { failure, success } from '../form';

/** Garajım ve Evim işlemleri (ADR-0141). */

export interface GarageInput {
  readonly categoryId: string;
  readonly name: string;
  readonly attributes: Readonly<Record<string, unknown>>;
  readonly placeId: string | null;
  readonly dates: Partial<Record<GarageReminder, string>>;
}

const refresh = () => revalidatePath('/[locale]/account/garage', 'page');

async function invalid<T>(): Promise<FormState<T>> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

export async function saveGarageItemAction(
  id: string | null,
  input: GarageInput,
): Promise<FormState> {
  if (id !== null && !isUuid(id)) return invalid();
  const result = await api(id ? `/v1/me/garage/${id}` : '/v1/me/garage', {
    method: id ? 'PUT' : 'POST',
    body: input,
  });
  if (!result.ok) return failure(result.error);
  refresh();
  return success();
}

export async function deleteGarageItemAction(id: string): Promise<FormState> {
  if (!isUuid(id)) return invalid();
  const result = await api(`/v1/me/garage/${id}`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refresh();
  return success();
}

/** Garajdaki kayıttan ilan taslağı; dönen kimlikle ilan sihirbazı açılır. */
export async function garageListingAction(id: string): Promise<FormState<{ id: string }>> {
  if (!isUuid(id)) return invalid();
  const result = await api<{ id: string }>(`/v1/me/garage/${id}/listing`, { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refresh();
  return success(undefined, result.data);
}
