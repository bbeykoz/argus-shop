'use server';

import type { FormState } from '@argus/bff';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { getLocale, getTranslations } from 'next-intl/server';
import { isReportOf, parseReportForm } from '../../lib/finance-reports';
import { marketFromSegment } from '../../lib/staff';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * Rapor isteği ve indirme (FINANCE, ADR-0054). Sütun başlıkları görevlinin arayüz dilinde.
 * İndirme bağlantısı API'de üretilir ve denetlenir; tarayıcı kısa ömürlü bağlantıya yönlenir.
 */
export async function requestReportAction(
  segment: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  const t = await getTranslations('admin.financeReports');
  const values = Object.fromEntries(
    ['kind', 'from', 'to', 'year'].map((key) => [key, String(form.get(key) ?? '')]),
  );
  if (!market) return { status: 'error', message: t('invalid') };
  const parsed = parseReportForm(form);
  if (!parsed.ok) {
    const tv = await getTranslations('web.validation');
    return {
      status: 'error',
      message: t('invalid'),
      fields: { [parsed.field]: tv('invalid_format') },
      values,
    };
  }
  const locale = await getLocale();
  const result = await api(adminPath(market, '/finance-reports'), {
    method: 'POST',
    body: { ...parsed.request, locale },
  });
  if (!result.ok) return failure(result.error, values);
  revalidatePath('/[locale]/[market]/finance-reports', 'page');
  return success(t('done.requested'));
}

export async function downloadReportAction(segment: string, id: string): Promise<FormState> {
  const market = marketFromSegment(segment);
  if (!market || !isReportOf(id, market)) {
    const t = await getTranslations('common.errors');
    return { status: 'error', message: t('notFound') };
  }
  const result = await api<{ url: string }>(adminPath(market, `/finance-reports/${id}/download`), {
    method: 'POST',
  });
  if (!result.ok) return failure(result.error);
  redirect(result.data.url);
}
