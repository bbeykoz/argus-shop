'use server';

import type { FormState } from '@argus/bff';
import { getTranslations } from 'next-intl/server';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';

/** Tatil modu (ADR-0136): dönüş günüyle başlar, istendiği an biter. */
export async function startHolidayAction(_: FormState, form: FormData): Promise<FormState> {
  const day = String(form.get('day') ?? '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    const t = await getTranslations('web.validation');
    return { status: 'error', fields: { day: t('invalid_value') }, values: { day } };
  }
  const result = await api('/v1/me/holiday', { method: 'PUT', body: { day } });
  if (!result.ok) return failure(result.error, { day });
  refreshPages();
  const t = await getTranslations('web.holiday');
  return success(t('started'));
}

export async function stopHolidayAction(): Promise<FormState> {
  const result = await api('/v1/me/holiday', { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  const t = await getTranslations('web.holiday');
  return success(t('stopped'));
}
