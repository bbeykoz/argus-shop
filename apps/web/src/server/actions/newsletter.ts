'use server';

import type { FormState } from '@argus/bff';
import { getTranslations } from 'next-intl/server';
import { api } from '../api';
import { failure, success } from '../form';

/** Bültenden çıkış (rakip 3a, ADR-0122): giriş gerekmez, e-postadaki anahtar yeter. */
export async function unsubscribeAction(token: string): Promise<FormState> {
  const result = await api('/v1/newsletter/unsubscribe', {
    method: 'POST',
    auth: false,
    body: { token },
  });
  if (!result.ok) return failure(result.error);
  const t = await getTranslations('web.newsletter');
  return success(t('success'));
}
