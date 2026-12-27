'use client';

import { IDLE, type FormState } from '@argus/bff';
import { normalizeCouponCode, type CouponKind } from '@argus/config';
import { formatDate, parseAmountInput } from '@argus/i18n';
import type { Currency, Locale } from '@argus/types';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { createCouponAction } from '../../server/actions/coupons';
import { FormAlert, SubmitButton, TextField } from '../form-parts';
import { CouponTicket } from './coupon-ticket';

const KINDS: readonly CouponKind[] = ['PERCENT', 'FIXED'];
const EMPTY = {
  kind: 'PERCENT' as CouponKind,
  code: '',
  percent: '10',
  amount: '',
  maxDiscount: '',
  minBasket: '',
  days: '30',
};

/** Mağaza kuponu açma formu; bilet yazdıkça alıcının göreceği biçimde çizilir. */
export function CouponForm({
  store,
  currency,
  locale,
  timeZone,
  today,
  limits,
}: {
  readonly store: { readonly slug: string; readonly name: string };
  readonly currency: Currency;
  readonly locale: Locale;
  readonly timeZone: string;
  /** Sunucudaki gün (ISO): önizleme sunucu ve istemcide aynı tarihi yazar. */
  readonly today: string;
  readonly limits: { readonly maxShareBps: number; readonly maxDays: number };
}) {
  const t = useTranslations('web.coupons.form');
  const [state, action] = useActionState<FormState, FormData>(createCouponAction, IDLE);
  const values = state.values ?? {};
  const [draft, setDraft] = useState(EMPTY);
  // Kupon açılınca form boşalır; sonuç mesajı kalır.
  const [handled, setHandled] = useState(state);
  if (state !== handled) {
    setHandled(state);
    if (state.status === 'success') setDraft(EMPTY);
  }
  const set = (name: keyof typeof draft) => (event: { readonly target: { value: string } }) =>
    setDraft({ ...draft, [name]: event.target.value });
  const percent = draft.kind === 'PERCENT';
  const money = (raw: string) => {
    const amountMinor = parseAmountInput(raw, currency, locale);
    return amountMinor ? { amountMinor, currency } : null;
  };
  const days = Math.min(Math.max(Number(draft.days) || 1, 1), limits.maxDays);
  const maxPercent = limits.maxShareBps / 100;

  return (
    <form action={action} className="flex flex-col gap-4" noValidate data-testid="coupon-form">
      <FormAlert state={state} />
      <div className="max-w-md" aria-hidden>
        <CouponTicket
          locale={locale}
          ends={formatDate(new Date(Date.parse(today) + days * 86_400_000), locale, timeZone)}
          coupon={{
            code: normalizeCouponCode(draft.code) ?? '',
            source: 'STORE',
            percentBps: percent
              ? Math.min(Math.max(Math.trunc(Number(draft.percent)) || 1, 1), maxPercent) * 100
              : null,
            amount: percent ? null : (money(draft.amount) ?? { amountMinor: 0, currency }),
            maxDiscount: percent ? money(draft.maxDiscount) : null,
            minBasket: money(draft.minBasket) ?? { amountMinor: 0, currency },
            personal: false,
            store,
          }}
        >
          <p className="text-sm font-bold tracking-wider">
            {normalizeCouponCode(draft.code) ?? t('codeExample')}
          </p>
        </CouponTicket>
      </div>
      <fieldset className="flex flex-wrap gap-4">
        <legend className="mb-2 text-sm font-medium">{t('kind')}</legend>
        {KINDS.map((kind) => (
          <label key={kind} className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="kind"
              value={kind}
              checked={draft.kind === kind}
              onChange={() => setDraft({ ...draft, kind })}
              className="size-4 accent-primary"
              data-testid={`coupon-kind-${kind}`}
            />
            {t(`kinds.${kind}`)}
          </label>
        ))}
      </fieldset>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          name="code"
          label={t('code')}
          hint={t('codeHint')}
          state={state}
          value={draft.code}
          onChange={set('code')}
          maxLength={24}
          autoComplete="off"
          autoCapitalize="characters"
        />
        {percent ? (
          <TextField
            name="percent"
            label={t('percent')}
            hint={t('percentHint', { max: maxPercent })}
            state={state}
            value={draft.percent}
            onChange={set('percent')}
            inputMode="numeric"
          />
        ) : (
          <TextField
            name="amount"
            label={t('amount', { currency })}
            state={state}
            value={draft.amount}
            onChange={set('amount')}
            inputMode="decimal"
          />
        )}
        {percent ? (
          <TextField
            name="maxDiscount"
            label={t('maxDiscount', { currency })}
            hint={t('optional')}
            state={state}
            value={draft.maxDiscount}
            onChange={set('maxDiscount')}
            inputMode="decimal"
          />
        ) : null}
        <TextField
          name="minBasket"
          label={t('minBasket', { currency })}
          hint={t('minBasketHint')}
          state={state}
          value={draft.minBasket}
          onChange={set('minBasket')}
          inputMode="decimal"
        />
        <TextField
          name="days"
          label={t('days')}
          hint={t('daysHint', { max: limits.maxDays })}
          state={state}
          value={draft.days}
          onChange={set('days')}
          inputMode="numeric"
        />
        <TextField
          name="usageLimit"
          label={t('usageLimit')}
          hint={t('usageLimitHint')}
          state={state}
          inputMode="numeric"
        />
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          name="listed"
          defaultChecked={state.values ? values.listed === 'on' : true}
          className="mt-0.5 size-4 accent-primary"
        />
        <span>{t('listed')}</span>
      </label>
      <p className="text-xs text-muted-foreground">{t('cost')}</p>
      <SubmitButton className="self-start" data-testid="coupon-create">
        {t('create')}
      </SubmitButton>
    </form>
  );
}
