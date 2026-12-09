'use server';

import { parseAmountInput } from '@argus/i18n';
import type { Currency, Locale } from '@argus/types';
import { getLocale, getTranslations } from 'next-intl/server';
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
