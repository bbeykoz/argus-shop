'use server';

import type { FormState } from '@argus/bff';
import { revalidatePath } from 'next/cache';
import { getTranslations } from 'next-intl/server';
import { isFinanceIdOf } from '../../lib/finance';
import { marketFromSegment } from '../../lib/staff';
import { parseExtendDays } from '../../lib/stores';
import { parseRejectNote } from '../../lib/users';
import { api } from '../api';
import { failure, success } from '../form';
import { adminPath } from '../moderation';

/**
 * Abonelik eylemleri (FINANCE, ADR-0057). Market ve kimlik biçimi burada denetlenir; yetki,
 * durum ve denetim kaydı API'de.
 */
function target(segment: string, id: string) {
  const market = marketFromSegment(segment);
  return market && isFinanceIdOf(id, market) ? market : null;
}

async function notFound(): Promise<FormState> {
  const t = await getTranslations('common.errors');
  return { status: 'error', message: t('notFound') };
}

const refresh = () => revalidatePath('/[locale]/[market]/stores', 'page');

/** Gerekçeli uzatma: gün 1–365, gerekçe 10–500 karakter. */
export async function extendSubscriptionAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return notFound();
  const values = { days: String(form.get('days') ?? ''), note: String(form.get('note') ?? '') };
  const t = await getTranslations('admin.stores');
  const tv = await getTranslations('web.validation');
  const days = parseExtendDays(form);
  const note = parseRejectNote(form);
  if (!days.ok || !note.ok) {
    return {
      status: 'error',
      message: t('invalid'),
      fields: {
        ...(days.ok ? {} : { days: tv('invalid_format') }),
        ...(note.ok ? {} : { note: tv(note.code) }),
      },
      values,
    };
  }
  const result = await api(adminPath(market, `/stores/subscriptions/${id}/extend`), {
    method: 'POST',
    body: { days: days.days, note: note.note },
  });
  if (!result.ok) return failure(result.error, values);
  refresh();
  return success(t('extend.done'));
}

/** İptal: süre hemen biter, iade yok; gerekçe zorunlu. */
export async function cancelSubscriptionAction(
  segment: string,
  id: string,
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const market = target(segment, id);
  if (!market) return notFound();
  const values = { note: String(form.get('note') ?? '') };
  const t = await getTranslations('admin.stores');
  const parsed = parseRejectNote(form);
  if (!parsed.ok) {
    const tv = await getTranslations('web.validation');
    return { status: 'error', message: t('invalid'), fields: { note: tv(parsed.code) }, values };
  }
  const result = await api(adminPath(market, `/stores/subscriptions/${id}/cancel`), {
    method: 'POST',
    body: { note: parsed.note },
  });
  if (!result.ok) return failure(result.error, values);
  refresh();
  return success(t('cancel.done'));
}
