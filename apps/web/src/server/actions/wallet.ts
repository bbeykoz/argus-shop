'use server';

import { parseAmountInput } from '@argus/i18n';
import type { Currency, Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import type { FormState } from '@argus/bff';
import type { WithdrawalView } from '../../lib/wallet';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';

const KEY = /^[A-Za-z0-9_-]{8,120}$/;

/**
 * Para çekme talebi (Faz 5g). `Idempotency-Key` sayfa açılırken üretilir: çift tıklama tek
 * talep. Tutar kullanıcının dilinde yazılır (`1.250,50`), API'ye alt birimle gider.
 */
export async function requestWithdrawalAction(
  currency: Currency,
  _: FormState<WithdrawalView>,
  form: FormData,
): Promise<FormState<WithdrawalView>> {
  const amount = String(form.get('amount') ?? '').trim();
  const key = String(form.get('idempotencyKey') ?? '');
  const t = await getTranslations('web');
  const locale = (await getLocale()) as Locale;
  const amountMinor = parseAmountInput(amount, currency, locale);
  if (!KEY.test(key) || amountMinor === null || amountMinor <= 0) {
    return {
      status: 'error',
      fields: { amount: t('validation.invalid_value') },
      values: { amount },
    };
  }
  const result = await api<WithdrawalView>('/v1/me/withdrawals', {
    method: 'POST',
    body: { amountMinor },
    headers: { 'Idempotency-Key': key },
  });
  if (!result.ok) return failure(result.error, { amount });
  refreshPages();
  return success(
    t(result.data.status === 'REVIEW' ? 'wallet.withdraw.review' : 'wallet.withdraw.sent'),
    result.data,
  );
}

const PUBLIC_ID = /^[a-z]{2}_[0-9a-f-]{36}$/;

/**
 * Fatura PDF'i (Faz 8d): API kısa ömürlü imzalı bağlantı verir, tarayıcı oraya yönlenir.
 * Bağlantı alınamazsa cüzdan sayfası uyarıyla açılır.
 */
export async function downloadInvoiceAction(id: string): Promise<void> {
  const result = PUBLIC_ID.test(id)
    ? await api<{ url: string }>(`/v1/me/invoices/${encodeURIComponent(id)}/download`, {
        method: 'POST',
      })
    : null;
  if (result?.ok) redirect(result.data.url);
  const locale = (await getLocale()) as Locale;
  redirect(`${getPathname({ href: '/account/wallet', locale })}?invoice=unavailable`);
}
