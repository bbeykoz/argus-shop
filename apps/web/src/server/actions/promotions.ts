'use server';

import type { FormState } from '@argus/bff';
import type { Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import { isUuid } from '../../lib/listing-api';
import { isPromotionMethod, selectionFromForm, type PurchaseResult } from '../../lib/promotions';
import { api } from '../api';
import { failure, refreshPages } from '../form';

const KEY = /^[A-Za-z0-9_-]{8,120}$/;

/**
 * Doping satın alma (Faz 8e). `Idempotency-Key` sayfa açılırken üretilir: çift tıklama tek
 * ödeme. Kartla ödemede ödeme kuruluşunun sayfasına, cüzdanla ödemede sonuçla aynı sayfaya
 * dönülür (yeni anahtarla).
 */
export async function purchasePromotionAction(
  listingId: string,
  _: FormState,
  form: FormData,
): Promise<FormState> {
  const t = await getTranslations('web');
  const key = String(form.get('idempotencyKey') ?? '');
  const method = form.get('method');
  const items = selectionFromForm(form);
  if (!isUuid(listingId) || !KEY.test(key) || !isPromotionMethod(method)) {
    return { status: 'error', message: t('validation.invalid_value') };
  }
  if (items.length === 0) return { status: 'error', message: t('promote.nothingSelected') };
  const result = await api<PurchaseResult>(`/v1/me/listings/${listingId}/promotions`, {
    method: 'POST',
    body: { items, method },
    headers: { 'Idempotency-Key': key },
  });
  if (!result.ok) return failure(result.error);
  if (result.data.redirectUrl) redirect(result.data.redirectUrl);
  refreshPages();
  const locale = (await getLocale()) as Locale;
  const path = getPathname({
    href: { pathname: '/account/listings/[id]/promote', params: { id: listingId } },
    locale,
  });
  redirect(`${path}?promoted=${result.data.purchase.status.toLowerCase()}`);
}
