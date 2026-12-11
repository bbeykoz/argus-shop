'use server';

import { text, type FormState } from '@argus/bff';
import { getTranslations } from 'next-intl/server';
import { api } from '../api';
import { failure, success } from '../form';

/** Sahte site bildirimi (Faz 7f, ADR-0049): giriş gerekmez; sınırlar API'de (IP başına). */
export async function reportPhishingAction(_: FormState, form: FormData): Promise<FormState> {
  const url = text(form, 'url') ?? '';
  const note = text(form, 'note');
  const result = await api('/v1/safety/phishing-reports', {
    method: 'POST',
    auth: false,
    body: { url, ...(note ? { note } : {}) },
  });
  if (!result.ok) return failure(result.error, { url, note: note ?? '' });
  const t = await getTranslations('safety.page');
  return success(t('sent'));
}
