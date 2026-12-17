'use server';

import type { FormState } from '@argus/bff';
import type { Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import { PUBLIC_ID } from '../../lib/orders';
import { categoryParam, isTicketId, type LiveChatStatus } from '../../lib/support';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';
import { fileField, uploadFile } from '../upload';

/** Destek talebi işlemleri (Faz 8j, ADR-0062). API hataları isteğin dilinde döner. */

const UPLOAD_KEY = /^uploads\/support\/[a-z]{2}\/[0-9a-f-]{36}\/[0-9a-f-]{36}$/;
const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();
const uploadKeys = (form: FormData) =>
  form
    .getAll('uploadKey')
    .map(String)
    .filter((key) => UPLOAD_KEY.test(key));

async function invalid<T = undefined>(): Promise<FormState<T>> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

/** Tek ek (görsel veya PDF) geçici alana yüklenir; anahtarı döner. */
export async function uploadAttachmentAction(form: FormData): Promise<FormState<{ key: string }>> {
  const file = fileField(form, 'file');
  if (!file) {
    const t = await getTranslations('web.validation');
    return { status: 'error', message: t('invalid_type') };
  }
  const uploaded = await uploadFile('/v1/support/uploads', file);
  return uploaded.ok ? success(undefined, uploaded.data) : failure(uploaded.error);
}

/** Yeni talep; açılınca talep sayfasına gidilir. */
export async function createTicketAction(_: FormState, form: FormData): Promise<FormState> {
  const values = {
    category: text(form, 'category'),
    subject: text(form, 'subject'),
    body: text(form, 'body'),
  };
  const category = categoryParam(values.category);
  if (!category) {
    const t = await getTranslations('web.support.form');
    return { status: 'error', fields: { category: t('categoryRequired') }, values };
  }
  const orderId = text(form, 'orderId');
  const listingId = text(form, 'listingId');
  const result = await api<{ id: string }>('/v1/support/tickets', {
    method: 'POST',
    body: {
      category,
      subject: values.subject,
      body: values.body,
      ...(PUBLIC_ID.test(orderId) ? { orderId } : {}),
      ...(PUBLIC_ID.test(listingId) ? { listingId } : {}),
      uploadKeys: uploadKeys(form),
    },
  });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  redirect(
    getPathname({
      href: { pathname: '/account/support/[id]', params: { id: result.data.id } },
      locale: (await getLocale()) as Locale,
    }),
  );
}

/** Kullanıcının iletisi (talep yeniden destek ekibinin yanıtını bekler). */
export async function replyTicketAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isTicketId(id)) return invalid();
  const values = { body: text(form, 'body') };
  const result = await api(`/v1/support/tickets/${id}/messages`, {
    method: 'POST',
    body: { body: values.body, uploadKeys: uploadKeys(form) },
  });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  const t = await getTranslations('web.support.ticket');
  return success(t('sent'));
}

export async function closeTicketAction(id: string): Promise<FormState> {
  if (!isTicketId(id)) return invalid();
  const result = await api(`/v1/support/tickets/${id}/close`, { method: 'POST' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  const t = await getTranslations('web.support.ticket');
  return success(t('closed'));
}

/** Kapanan talebe bir kez memnuniyet puanı. */
export async function rateTicketAction(
  id: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isTicketId(id)) return invalid();
  const values = { rating: text(form, 'rating'), comment: text(form, 'comment') };
  if (!/^[1-5]$/.test(values.rating)) {
    const t = await getTranslations('web.support.rating');
    return { status: 'error', fields: { rating: t('required') }, values };
  }
  const result = await api(`/v1/support/tickets/${id}/rating`, {
    method: 'POST',
    body: {
      rating: Number(values.rating),
      ...(values.comment ? { comment: values.comment } : {}),
    },
  });
  if (!result.ok) return failure(result.error, values);
  refreshPages();
  const t = await getTranslations('web.support.rating');
  return success(t('thanks'));
}

/** Canlı destek durumu: yalnızca düğmeye basılınca sorulur (sayfa yükünde istek yok). */
export async function liveChatAction(): Promise<FormState<LiveChatStatus>> {
  const result = await api<LiveChatStatus>('/v1/support/live-chat');
  return result.ok ? success(undefined, result.data) : failure(result.error);
}
