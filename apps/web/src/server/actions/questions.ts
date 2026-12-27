'use server';

import type { FormState } from '@argus/bff';
import { listingIdFromParam } from '@argus/types';
import { getTranslations } from 'next-intl/server';
import { isQuestionId } from '../../lib/questions';
import { REPORT_REASONS } from '../../lib/reviews';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';

/** Soru, cevap ve şikâyet (giydirme e3, ADR-0108). API hataları isteğin dilinde döner. */

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

async function invalid(): Promise<FormState> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

export async function askQuestionAction(
  listingId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (listingIdFromParam(listingId) !== listingId) return invalid();
  const values = { text: text(form, 'text') };
  const result = await api(`/v1/listings/${listingId}/questions`, {
    method: 'POST',
    body: values,
  });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  const t = await getTranslations('web.questions.form');
  return success(t('sent'));
}

export async function answerQuestionAction(
  questionId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isQuestionId(questionId)) return invalid();
  const values = { text: text(form, 'text') };
  const result = await api(`/v1/questions/${questionId}/answer`, { method: 'POST', body: values });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  const t = await getTranslations('web.questions.reply');
  return success(t('sent'));
}

export async function reportQuestionAction(
  questionId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isQuestionId(questionId)) return invalid();
  const values = { reason: text(form, 'reason'), note: text(form, 'note') };
  const t = await getTranslations('web.reviews.report');
  const reason = REPORT_REASONS.find((r) => r === values.reason);
  if (!reason) return { status: 'error', fields: { reason: t('reasonRequired') }, values };
  const result = await api(`/v1/questions/${questionId}/report`, {
    method: 'POST',
    body: { reason, ...(values.note ? { note: values.note } : {}) },
  });
  if (!result.ok) return failure(result.error, values);
  return success(t('sent'));
}
