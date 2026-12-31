'use server';

import type { FormState } from '@argus/bff';
import { parseAmountInput } from '@argus/i18n';
import type { Currency, Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import type { FavoriteOfferLinks } from '../../lib/favorite-offer';
import { isUuid } from '../../lib/listing-api';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';

async function invalid(): Promise<FormState> {
  const t = await getTranslations('common');
  return { status: 'error', message: t('errors.notFound') };
}

/** Satıcı: ilanı favorileyenlere süreli özel fiyat (ADR-0130). */
export async function sendFavoriteOfferAction(
  listingId: string,
  currency: Currency,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  if (!isUuid(listingId)) return invalid();
  const amount = String(form.get('amount') ?? '');
  const amountMinor = parseAmountInput(amount, currency, (await getLocale()) as Locale);
  if (amountMinor === null || amountMinor <= 0) {
    const t = await getTranslations('web.validation');
    return { status: 'error', fields: { amount: t('invalid_value') }, values: { amount } };
  }
  const result = await api(`/v1/me/listings/${listingId}/favorite-offer`, {
    method: 'POST',
    body: { amountMinor },
  });
  if (!result.ok) {
    const state = await failure(result.error, { amount });
    // API alanı kuruş/cent adıyla döner; ekrandaki alanın adı `amount`.
    const error = state.fields?.amountMinor;
    return error ? { ...state, fields: { amount: error } } : state;
  }
  refreshPages();
  const t = await getTranslations('web.favoriteOffer');
  return success(t('sent'));
}

export async function cancelFavoriteOfferAction(listingId: string): Promise<FormState> {
  if (!isUuid(listingId)) return invalid();
  const result = await api(`/v1/me/listings/${listingId}/favorite-offer`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  const t = await getTranslations('web.favoriteOffer');
  return success(t('cancelled'));
}

/** Alıcı özel fiyatı kabul eder: ödeme sayfasına, ödenemeyen ilanda (araç, emlak) sohbete gider. */
export async function acceptFavoriteOfferAction(offerId: string): Promise<FormState> {
  if (!isUuid(offerId)) return invalid();
  const result = await api<FavoriteOfferLinks>(`/v1/me/favorite-offers/${offerId}/accept`, {
    method: 'POST',
  });
  if (!result.ok) return failure(result.error);
  const locale = (await getLocale()) as Locale;
  const { checkoutOfferId, conversationId } = result.data;
  redirect(
    checkoutOfferId
      ? getPathname({
          href: { pathname: '/checkout/[offerId]', params: { offerId: checkoutOfferId } },
          locale,
        })
      : getPathname({
          href: { pathname: '/messages/[id]', params: { id: conversationId } },
          locale,
        }),
  );
}
