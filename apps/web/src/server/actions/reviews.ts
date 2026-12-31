'use server';

import type { FormState } from '@argus/bff';
import { getTranslations } from 'next-intl/server';
import { PUBLIC_ID } from '../../lib/orders';
import { isReviewId, REPORT_REASONS } from '../../lib/reviews';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';
import { fileField, uploadFile } from '../upload';

/** Puan ve yorum işlemleri (Faz 8i, ADR-0061). API hataları isteğin dilinde döner. */

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

async function invalid<T = undefined>(): Promise<FormState<T>> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

/** Yoruma eklenecek tek fotoğraf geçici alana yüklenir; anahtarı döner (ADR-0137). */
export async function uploadReviewPhotoAction(
  orderId: string,
  form: FormData,
): Promise<FormState<{ key: string }>> {
  if (!PUBLIC_ID.test(orderId)) return invalid();
  const file = fileField(form, 'photo');
  if (!file) {
    const t = await getTranslations('web.reviews.photos');
    return { status: 'error', message: t('failed') };
  }
  const uploaded = await uploadFile(`/v1/orders/${orderId}/review/photos/uploads`, file);
  return uploaded.ok ? success(undefined, uploaded.data) : failure(uploaded.error);
}

/** Alıcının yorumu: ilk yazış (`create`) veya düzenleme (`edit`). */
export async function reviewAction(
  orderId: string,
  mode: 'create' | 'edit',
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!PUBLIC_ID.test(orderId) || (mode !== 'create' && mode !== 'edit')) return invalid();
  const values = { rating: text(form, 'rating'), comment: text(form, 'comment') };
  if (!/^[1-5]$/.test(values.rating)) {
    const t = await getTranslations('web.reviews.form');
    return { status: 'error', fields: { rating: t('ratingRequired') }, values };
  }
  const result = await api(`/v1/orders/${orderId}/review`, {
    method: mode === 'create' ? 'POST' : 'PATCH',
    body: {
      rating: Number(values.rating),
      ...(values.comment ? { comment: values.comment } : {}),
      ...(form.has('withPhotos') ? { photos: form.getAll('photos').map(String) } : {}),
    },
  });
  if (!result.ok) {
    const state = await failure<undefined>(result.error, values);
    // Fotoğraf hatasının açıklaması alanın altında durur ("Geçersiz değer" yerine).
    return state.fields?.photos
      ? { status: 'error', fields: { ...state.fields, photos: result.error.message }, values }
      : state;
  }
  refreshPages();
  const t = await getTranslations('web.reviews.form');
  return success(mode === 'create' ? t('created') : t('edited'));
}

/** Satıcının tek yanıtı (sipariş sayfasından). */
export async function replyAction(
  reviewId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isReviewId(reviewId)) return invalid();
  const values = { text: text(form, 'text') };
  const result = await api(`/v1/reviews/${reviewId}/reply`, {
    method: 'POST',
    body: { text: values.text },
  });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  const t = await getTranslations('web.reviews.reply');
  return success(t('sent'));
}

/** Yorum şikâyeti (oturum açmış herkes). */
export async function reportReviewAction(
  reviewId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isReviewId(reviewId)) return invalid();
  const values = { reason: text(form, 'reason'), note: text(form, 'note') };
  const reason = REPORT_REASONS.find((r) => r === values.reason);
  if (!reason) {
    const t = await getTranslations('web.reviews.report');
    return { status: 'error', fields: { reason: t('reasonRequired') }, values };
  }
  const result = await api(`/v1/reviews/${reviewId}/report`, {
    method: 'POST',
    body: { reason, ...(values.note ? { note: values.note } : {}) },
  });
  if (!result.ok) return failure(result.error, values);
  const t = await getTranslations('web.reviews.report');
  return success(t('sent'));
}
