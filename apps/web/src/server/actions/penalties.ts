'use server';

import { getTranslations } from 'next-intl/server';
import type { FormState } from '@argus/bff';
import { PUBLIC_ID } from '../../lib/orders';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';

/** Yaptırıma itiraz (DSA md. 20): yaptırım başına bir kez; başka görevli inceler. */
export async function appealPenaltyAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!PUBLIC_ID.test(id)) {
    const t = await getTranslations('common');
    return { status: 'error', message: t('errors.notFound') };
  }
  const statement = String(form.get('statement') ?? '').trim();
  const result = await api(`/v1/me/penalties/${id}/appeal`, {
    method: 'POST',
    body: { statement },
  });
  if (!result.ok) return failure(result.error, { statement });
  refreshPages();
  return success();
}
