'use server';

import { text, type FormState } from '@argus/bff';
import { getTranslations } from 'next-intl/server';
import { isUuid } from '../../lib/listing-api';
import { api } from '../api';
import { pageContext } from '../context';
import { failure, refreshPages, success } from '../form';

const FIELDS = ['kind', 'buy', 'pay', 'count', 'percent', 'category', 'days'] as const;
/** API alanı → form alanı; `minQuantity` türe göre değişir. */
const FORM_FIELD: Readonly<Record<string, string>> = {
  payQuantity: 'pay',
  percentBps: 'percent',
  categoryKey: 'category',
};
const whole = (value: string | undefined) =>
  value && /^\d{1,4}$/.test(value) ? Number(value) : null;

/** Mağazanın çoklu alım kampanyasını açar. Kurallar API'de; burada alan hataları çevrilir. */
export async function createMultiBuyAction(_: FormState, form: FormData): Promise<FormState> {
  const t = await getTranslations('web.multiBuy.form');
  const { config } = await pageContext();
  const { maxShareBps, maxDays } = config.multiBuy;
  const values = Object.fromEntries(FIELDS.map((name) => [name, text(form, name) ?? '']));
  const buyPay = values.kind === 'BUY_PAY';
  const messages: Record<string, string> = {
    percent: t('errors.percent', { max: maxShareBps / 100 }),
    days: t('errors.days', { max: maxDays }),
  };
  const invalid = (names: readonly string[]): FormState => ({
    status: 'error',
    message: t('errors.title'),
    fields: Object.fromEntries(names.map((name) => [name, messages[name] ?? t('errors.choice')])),
    values,
  });
  const minQuantity = whole(buyPay ? values.buy : values.count);
  const payQuantity = whole(values.pay);
  const percent = whole(values.percent);
  const days = whole(values.days);
  const wrong = [
    ...(minQuantity ? [] : [buyPay ? 'buy' : 'count']),
    ...(buyPay && !payQuantity ? ['pay'] : []),
    ...(!buyPay && !percent ? ['percent'] : []),
    ...(days ? [] : ['days']),
  ];
  if (wrong.length > 0) return invalid(wrong);
  const result = await api('/v1/me/multi-buy', {
    method: 'POST',
    body: {
      minQuantity,
      days,
      ...(values.category ? { categoryKey: values.category } : {}),
      ...(buyPay
        ? { kind: 'BUY_PAY', payQuantity }
        : { kind: 'QUANTITY', percentBps: percent! * 100 }),
    },
  });
  if (!result.ok) {
    const fields = (result.error.fields ?? []).map(
      ({ field }) => FORM_FIELD[field] ?? (field === 'days' ? field : buyPay ? 'buy' : 'count'),
    );
    return fields.length > 0 ? invalid(fields) : failure(result.error, values);
  }
  refreshPages();
  return success(t('created'));
}

export async function disableMultiBuyAction(id: string): Promise<void> {
  if (!isUuid(id)) return;
  await api(`/v1/me/multi-buy/${id}/disable`, { method: 'POST' });
  refreshPages();
}
