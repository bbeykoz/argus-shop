'use server';

import type { FormState } from '@argus/bff';
import { parseAmountInput } from '@argus/i18n';
import type { Currency, Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import { isRequestId } from '../../lib/buy-requests';
import { isUuid } from '../../lib/listing-api';
import { REPORT_REASONS } from '../../lib/reviews';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';

/** Alım ilanı (rakip farkı 6, ADR-0134). API hataları isteğin dilinde döner. */

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

async function invalid(): Promise<FormState> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

export async function createBuyRequestAction(
  categoryId: string,
  currency: Currency,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isUuid(categoryId)) return invalid();
  const locale = (await getLocale()) as Locale;
  const values = {
    title: text(form, 'title'),
    description: text(form, 'description'),
    budget: text(form, 'budget'),
    placeId: text(form, 'placeId'),
  };
  const budgetMinor = values.budget ? parseAmountInput(values.budget, currency, locale) : null;
  if (values.budget && (budgetMinor === null || budgetMinor <= 0)) {
    const t = await getTranslations('web.validation');
    return { status: 'error', fields: { budget: t('invalid_value') }, values };
  }
  const result = await api<{ id: string }>('/v1/buy-requests', {
    method: 'POST',
    body: {
      categoryId,
      title: values.title,
      description: values.description,
      budgetMinor,
      placeId: values.placeId || null,
    },
  });
  if (!result.ok) {
    const state = await failure(result.error, values);
    // API alanı kuruş/cent adıyla döner; ekrandaki alanın adı `budget`.
    const { budgetMinor: budget, ...fields } = state.fields ?? {};
    return budget ? { ...state, fields: { ...fields, budget } } : state;
  }
  refreshPages();
  redirect(
    getPathname({
      href: { pathname: '/wanted/[id]', params: { id: result.data.id } },
      locale,
    }),
  );
}

export async function closeBuyRequestAction(id: string): Promise<FormState> {
  if (!isRequestId(id)) return invalid();
  const result = await api(`/v1/buy-requests/${id}/close`, { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  const t = await getTranslations('web.buyRequests.owner');
  return success(t('closed'));
}

/** Süresi dolan alım ilanını aynı metinle yeniden yayınlar. */
export async function renewBuyRequestAction(id: string): Promise<FormState> {
  if (!isRequestId(id)) return invalid();
  const result = await api(`/v1/buy-requests/${id}/renew`, { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  return success();
}

/** Satıcı ilanını önerir ya da önerisini geri alır. */
export async function offerListingAction(
  id: string,
  listingId: string,
  offered: boolean,
): Promise<FormState> {
  if (!isRequestId(id) || !isUuid(listingId)) return invalid();
  const result = await api(`/v1/buy-requests/${id}/offers/${listingId}`, {
    method: offered ? 'PUT' : 'DELETE',
  });
  if (!result.ok) return failure(result.error);
  refreshPages();
  return success();
}

export async function reportBuyRequestAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isRequestId(id)) return invalid();
  const values = { reason: text(form, 'reason'), note: text(form, 'note') };
  const t = await getTranslations('web.reviews.report');
  const reason = REPORT_REASONS.find((r) => r === values.reason);
  if (!reason) return { status: 'error', fields: { reason: t('reasonRequired') }, values };
  const result = await api(`/v1/buy-requests/${id}/report`, {
    method: 'POST',
    body: { reason, ...(values.note ? { note: values.note } : {}) },
  });
  if (!result.ok) return failure(result.error, values);
  return success(t('sent'));
}
