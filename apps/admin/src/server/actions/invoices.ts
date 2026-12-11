'use server';

import type { FormState } from '@argus/bff';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { isFinanceIdOf } from '../../lib/finance';
import { isPeriodValue } from '../../lib/invoices';
import { marketFromSegment } from '../../lib/staff';
import { parseRejectNote } from '../../lib/users';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * Fatura eylemleri (FINANCE, ADR-0055). Market ve kimlik biçimi burada denetlenir; yetki,
 * durum geçişi ve denetim kaydı API'de.
 */
function target(segment: string, id: string) {
  const market = marketFromSegment(segment);
  return market && isFinanceIdOf(id, market) ? market : null;
}

async function notFound(): Promise<FormState> {
  const t = await getTranslations('common.errors');
  return { status: 'error', message: t('notFound') };
}

const refresh = () => revalidatePath('/[locale]/[market]/invoices', 'page');

/** Dönemi elle çalıştırır (ör. aylık iş kaçtıysa); faturası olan satıcı atlanır. */
export async function runInvoicesAction(
  segment: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = marketFromSegment(segment);
  const t = await getTranslations('admin.invoices');
  const period = String(form.get('period') ?? '');
  if (!market) return { status: 'error', message: t('invalid') };
  if (!isPeriodValue(period)) {
    const tv = await getTranslations('web.validation');
    return {
      status: 'error',
      message: t('invalid'),
      fields: { period: tv('invalid_format') },
      values: { period },
    };
  }
  const result = await api<{ created: number }>(adminPath(market, '/invoices/run'), {
    method: 'POST',
    body: { period },
  });
  if (!result.ok) return failure(result.error, { period });
  refresh();
  return success(t('run.done', { count: result.data.created }));
}

export async function retryInvoiceAction(segment: string, id: string): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return notFound();
  const result = await api(adminPath(market, `/invoices/${id}/retry`), { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refresh();
  const t = await getTranslations('admin.invoices');
  return success(t('retry.done'));
}

/** İptal gerekçesi 10–500 karakter; denetim kaydında kalır. */
export async function cancelInvoiceAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return notFound();
  const values = { note: String(form.get('note') ?? '') };
  const t = await getTranslations('admin.invoices');
  const parsed = parseRejectNote(form);
  if (!parsed.ok) {
    const tv = await getTranslations('web.validation');
    return { status: 'error', message: t('invalid'), fields: { note: tv(parsed.code) }, values };
  }
  const result = await api(adminPath(market, `/invoices/${id}/cancel`), {
    method: 'POST',
    body: { note: parsed.note },
  });
  if (!result.ok) return failure(result.error, values);
  refresh();
  return success(t('cancel.done'));
}

/** PDF: API denetler ve kısa ömürlü bağlantı verir; tarayıcı oraya yönlenir. */
export async function downloadInvoiceAction(segment: string, id: string): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return notFound();
  const result = await api<{ url: string }>(adminPath(market, `/invoices/${id}/download`), {
    method: 'POST',
  });
  if (!result.ok) return failure(result.error);
  redirect(result.data.url);
}
