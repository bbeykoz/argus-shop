'use server';

import { text, type FormState } from '@argus/bff';
import { formatMoney, parseAmountInput } from '@argus/i18n';
import { getTranslations } from 'next-intl/server';
import { isUuid } from '../../lib/listing-api';
import { api } from '../api';
import { pageContext } from '../context';
import { failure, refreshPages, success } from '../form';

const FIELDS = [
  'code',
  'kind',
  'percent',
  'amount',
  'maxDiscount',
  'minBasket',
  'days',
  'usageLimit',
] as const;
/** API alanı → form alanı. */
const FORM_FIELD: Readonly<Record<string, string>> = {
  percentBps: 'percent',
  amountMinor: 'amount',
  maxDiscountMinor: 'maxDiscount',
  minBasketMinor: 'minBasket',
};
const whole = (value: string) => (/^\d{1,7}$/.test(value) ? Number(value) : null);

/**
 * Mağaza kuponu açar. Kurallar API'de; burada yalnızca yazılan sayılar okunur ve alan hataları
 * satıcının düzeltebileceği cümlelere çevrilir.
 */
export async function createCouponAction(_: FormState, form: FormData): Promise<FormState> {
  const t = await getTranslations('web.coupons.form');
  const { locale, config } = await pageContext();
  const values = Object.fromEntries(FIELDS.map((name) => [name, text(form, name) ?? '']));
  values.listed = form.get('listed') === 'on' ? 'on' : '';
  const percent = values.kind === 'PERCENT';
  const amountOf = (raw: string) =>
    raw === '' ? 0 : parseAmountInput(raw, config.currency, locale);
  const percentValue = whole(values.percent ?? '');
  const amountMinor = amountOf(values.amount ?? '');
  const maxDiscountMinor = amountOf(values.maxDiscount ?? '');
  const minBasketMinor = amountOf(values.minBasket ?? '');
  const days = whole(values.days ?? '');
  const usageLimit = values.usageLimit ? whole(values.usageLimit) : undefined;
  const { maxStoreShareBps: share, maxDays } = config.coupons;
  const messages: Record<string, string> = {
    code: t('errors.code'),
    percent: t('errors.percent', { max: share / 100 }),
    amount: t('errors.amount'),
    maxDiscount: t('errors.amount'),
    minBasket: amountMinor
      ? t('errors.minBasket', {
          amount: formatMoney(
            {
              amountMinor: Math.ceil((amountMinor * 10_000) / share / 100) * 100,
              currency: config.currency,
            },
            locale,
          ),
        })
      : t('errors.amount'),
    days: t('errors.days', { max: maxDays }),
    usageLimit: t('errors.usageLimit'),
  };
  const invalid = (names: readonly string[]): FormState => ({
    status: 'error',
    message: t('errors.title'),
    fields: Object.fromEntries(names.map((name) => [name, messages[name] ?? t('errors.title')])),
    values,
  });
  const wrong = [
    ...(percent && !percentValue ? ['percent'] : []),
    ...(!percent && !amountMinor ? ['amount'] : []),
    ...(percent && maxDiscountMinor === null ? ['maxDiscount'] : []),
    ...(minBasketMinor === null ? ['minBasket'] : []),
    ...(days ? [] : ['days']),
    ...(usageLimit === null || usageLimit === 0 ? ['usageLimit'] : []),
  ];
  if (wrong.length > 0) return invalid(wrong);
  const result = await api('/v1/me/coupons', {
    method: 'POST',
    body: {
      code: values.code,
      ...(percent
        ? {
            kind: 'PERCENT',
            percentBps: percentValue! * 100,
            ...(maxDiscountMinor ? { maxDiscountMinor } : {}),
          }
        : { kind: 'FIXED', amountMinor }),
      minBasketMinor,
      days,
      ...(usageLimit ? { usageLimit } : {}),
      listed: values.listed === 'on',
    },
  });
  if (!result.ok) {
    const fields = (result.error.fields ?? []).map(({ field }) => FORM_FIELD[field] ?? field);
    return fields.length > 0 ? invalid(fields) : failure(result.error, values);
  }
  refreshPages();
  return success(t('created'));
}

export async function disableCouponAction(id: string): Promise<void> {
  if (!isUuid(id)) return;
  await api(`/v1/me/coupons/${id}/disable`, { method: 'POST' });
  refreshPages();
}
