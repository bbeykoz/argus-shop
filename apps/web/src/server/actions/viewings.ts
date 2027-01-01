'use server';

import type { FormState } from '@argus/bff';
import { getTranslations } from 'next-intl/server';
import { revalidatePath } from 'next/cache';
import { isUuid } from '../../lib/listing-api';
import { api } from '../api';
import { failure, success } from '../form';

/** Ev gezme randevusu işlemleri (ADR-0149). */

function refresh() {
  revalidatePath('/[locale]/account/viewings', 'page');
  revalidatePath('/[locale]/listing/[slug]', 'page');
}

async function missing(): Promise<FormState> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

export async function bookViewingAction(_state: FormState, form: FormData): Promise<FormState> {
  const slot = form.get('slot');
  if (typeof slot !== 'string' || !isUuid(slot)) return missing();
  const result = await api(`/v1/me/viewings/${slot}`, { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refresh();
  return success();
}

export async function cancelViewingAction(id: string): Promise<FormState> {
  if (!isUuid(id)) return missing();
  const result = await api(`/v1/me/viewings/${id}`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refresh();
  return success();
}

export async function saveViewingPlanAction(
  listingId: string,
  input: { readonly times: readonly string[]; readonly note: string },
): Promise<FormState> {
  if (!isUuid(listingId)) return missing();
  const result = await api(`/v1/me/viewings/listings/${listingId}`, { method: 'PUT', body: input });
  if (!result.ok) return failure(result.error);
  revalidatePath('/[locale]/account/listings/[id]/viewings', 'page');
  refresh();
  return success();
}
