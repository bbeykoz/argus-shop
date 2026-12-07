'use server';

import type { Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import { raw, text, type FormState } from '../../lib/form-state';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';
import { clearSession } from '../session';

export async function setMarketingConsentAction(granted: boolean): Promise<void> {
  await api('/v1/me/consents/marketing', { method: 'PUT', body: { granted } });
  refreshPages();
}

export async function requestExportAction(): Promise<FormState> {
  const result = await api('/v1/me/data-export', { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  const t = await getTranslations('web.privacy');
  return success(t('exportRequested'));
}

export async function deleteAccountAction(_: FormState, form: FormData): Promise<FormState> {
  if (form.get('confirm') !== 'on') {
    const t = await getTranslations('web.validation');
    return { status: 'error', fields: { confirm: t('invalid_value') } };
  }
  const code = text(form, 'code');
  const result = await api<{ status: string; scheduledFor: string }>('/v1/me/delete', {
    method: 'POST',
    body: { password: raw(form, 'password'), ...(code ? { code } : {}) },
  });
  if (!result.ok) return failure(result.error);
  // API tüm oturumları kapattı; bu cihazın çerezleri de silinir.
  await clearSession();
  const login = getPathname({ href: '/login', locale: (await getLocale()) as Locale });
  redirect(`${login}?deleted=${result.data.scheduledFor.slice(0, 10)}`);
}
