'use server';

import { parseAmountInput } from '@argus/i18n';
import type { Currency, Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import type { FormState } from '@argus/bff';
import { getPathname } from '../../i18n/navigation';
import type { MessagePage, MessageView, OfferView } from '../../lib/messaging';
import { api } from '../api';
import { failure, success } from '../form';
import { loadMessages } from '../messaging';
import { fileField, uploadFile } from '../upload';

/** Mesajlaşma işlemleri (Faz 4d). API hataları isteğin dilinde döner. */

const ID = /^[a-z]{2}_[0-9a-f-]{36}$/;

async function invalid<T>(): Promise<FormState<T>> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

/** İlan sayfasından ilk ileti: sohbet açılır (veya mevcut sohbete eklenir), sohbete gidilir. */
export async function startConversationAction(
  listingId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const text = String(form.get('text') ?? '');
  const result = await api<{ id: string }>('/v1/conversations', {
    method: 'POST',
    body: { listingId, text },
  });
  if (!result.ok) return failure(result.error, { text });
  const locale = (await getLocale()) as Locale;
  const path = getPathname({
    href: { pathname: '/messages/[id]', params: { id: result.data.id } },
    locale,
  });
  // "Teklif ver" ile başlayan sohbet teklif formu açık açılır (giydirme c).
  redirect(form.get('offer') === '1' ? `${path}?offer=1` : path);
}

/**
 * Ürün sayfasından teklif (giydirme c): tutar önce doğrulanır, sonra sohbet açılır ve teklif
 * gönderilir. Tutar girilmeden satıcıya ileti gitmez. Teklif reddedilirse (ör. sınır) sohbet
 * teklif formu açık gelir ve hata orada görülür.
 */
export async function startOfferAction(
  listingId: string,
  currency: Currency,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const amount = String(form.get('amount') ?? '');
  const locale = (await getLocale()) as Locale;
  const amountMinor = parseAmountInput(amount, currency, locale);
  if (amountMinor === null || amountMinor <= 0) {
    const t = await getTranslations('web.validation');
    return { status: 'error', fields: { amount: t('invalid_value') }, values: { amount } };
  }
  const tMessages = await getTranslations('web.messages');
  const started = await api<{ id: string }>('/v1/conversations', {
    method: 'POST',
    body: { listingId, text: tMessages('quick.offer') },
  });
  if (!started.ok) return failure(started.error, { amount });
  const path = getPathname({
    href: { pathname: '/messages/[id]', params: { id: started.data.id } },
    locale,
  });
  const offer = await api<OfferView>(`/v1/conversations/${started.data.id}/offers`, {
    method: 'POST',
    body: { amountMinor },
  });
  redirect(offer.ok ? path : `${path}?offer=1`);
}

/**
 * Takas masasından teklif (ADR-0148): sohbet açılır, takas teklifi gider. Teklif reddedilirse
 * (bekleyen teklif, takasa kapalı ilan) hata masada görünür.
 */
export async function startSwapAction(
  listingId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const own = String(form.get('own') ?? '');
  const amountMinor = Number(form.get('amountMinor'));
  const payer = String(form.get('payer') ?? '') || null;
  const tMessages = await getTranslations('web.messages');
  const started = await api<{ id: string }>('/v1/conversations', {
    method: 'POST',
    body: { listingId, text: tMessages('quick.swapOffer') },
  });
  if (!started.ok) return failure(started.error);
  const offer = await api<OfferView>(`/v1/conversations/${started.data.id}/swap-offers`, {
    method: 'POST',
    body: { listingId: own, amountMinor, payer },
  });
  if (!offer.ok) return failure(offer.error);
  const locale = (await getLocale()) as Locale;
  redirect(
    getPathname({
      href: { pathname: '/messages/[id]', params: { id: started.data.id } },
      locale,
    }),
  );
}

export async function sendMessageAction(
  conversationId: string,
  text: string,
): Promise<FormState<MessageView>> {
  if (!ID.test(conversationId)) return invalid();
  const result = await api<MessageView>(`/v1/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: { text },
  });
  return result.ok ? success(undefined, result.data) : failure(result.error, { text });
}

export async function sendPhotoAction(
  conversationId: string,
  form: FormData,
): Promise<FormState<MessageView>> {
  if (!ID.test(conversationId)) return invalid();
  const file = fileField(form, 'photo');
  if (!file) {
    const t = await getTranslations('web.validation');
    return { status: 'error', message: t('invalid_type') };
  }
  const uploaded = await uploadFile(`/v1/conversations/${conversationId}/photos/uploads`, file);
  if (!uploaded.ok) return failure(uploaded.error);
  const result = await api<MessageView>(`/v1/conversations/${conversationId}/photos`, {
    method: 'POST',
    body: { key: uploaded.data.key },
  });
  return result.ok ? success(undefined, result.data) : failure(result.error);
}

export async function markReadAction(conversationId: string): Promise<void> {
  if (!ID.test(conversationId)) return;
  await api(`/v1/conversations/${conversationId}/read`, { method: 'POST' });
}

/** Önceki sayfa (`before`) veya son sayfa. */
export async function olderMessagesAction(
  conversationId: string,
  before?: string,
): Promise<MessagePage> {
  return loadMessages(conversationId, before);
}

export async function makeOfferAction(
  conversationId: string,
  currency: Currency,
  amount: string,
): Promise<FormState<OfferView>> {
  if (!ID.test(conversationId)) return invalid();
  const locale = (await getLocale()) as Locale;
  const amountMinor = parseAmountInput(amount, currency, locale);
  if (amountMinor === null || amountMinor <= 0) {
    const t = await getTranslations('web.validation');
    return { status: 'error', message: t('invalid_value'), values: { amount } };
  }
  const result = await api<OfferView>(`/v1/conversations/${conversationId}/offers`, {
    method: 'POST',
    body: { amountMinor },
  });
  return result.ok ? success(undefined, result.data) : failure(result.error, { amount });
}

export async function respondOfferAction(
  offerId: string,
  response: 'accept' | 'reject' | 'withdraw',
): Promise<FormState<{ checkoutOfferId: string | null }>> {
  if (!ID.test(offerId)) return invalid();
  const result = await api<{ checkoutOfferId: string | null }>(
    `/v1/offers/${offerId}/${response}`,
    {
      method: 'POST',
    },
  );
  return result.ok
    ? success(undefined, { checkoutOfferId: result.data.checkoutOfferId })
    : failure(result.error);
}

export async function blockUserAction(userId: string, block: boolean): Promise<FormState> {
  const result = block
    ? await api('/v1/blocks', { method: 'POST', body: { userId } })
    : await api(`/v1/blocks/${encodeURIComponent(userId)}`, { method: 'DELETE' });
  return result.ok ? success() : failure(result.error);
}

export async function reportConversationAction(
  conversationId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!ID.test(conversationId)) return invalid();
  const reason = String(form.get('reason') ?? '');
  const note = String(form.get('note') ?? '').trim();
  const result = await api(`/v1/conversations/${conversationId}/reports`, {
    method: 'POST',
    body: { reason, ...(note ? { note } : {}) },
  });
  if (!result.ok) return failure(result.error, { reason, note });
  const t = await getTranslations('web.messages');
  return success(t('reported'));
}
