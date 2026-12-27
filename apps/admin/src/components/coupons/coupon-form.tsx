'use client';

import { IDLE, type FormState } from '@argus/bff';
import type { Currency } from '@argus/types';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { createCouponAction } from '../../server/actions/coupons';
import { CheckboxField, FormAlert, SelectField, SubmitButton, TextField } from '../form-parts';

/** Argus kuponu açma formu. */
export function CouponForm({
  market,
  currency,
  maxDays,
}: {
  readonly market: string;
  readonly currency: Currency;
  readonly maxDays: number;
}) {
  const t = useTranslations('admin.coupons.form');
  const [state, action] = useActionState<FormState, FormData>(
    createCouponAction.bind(null, market),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="coupon-form">
      <FormAlert state={state} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <TextField
          name="code"
          label={t('code')}
          hint={t('codeHint')}
          state={state}
          autoComplete="off"
          maxLength={24}
        />
        <SelectField name="kind" label={t('kind')} state={state}>
          <option value="FIXED">{t('kinds.FIXED')}</option>
          <option value="PERCENT">{t('kinds.PERCENT')}</option>
        </SelectField>
        <TextField
          name="value"
          label={t('value')}
          hint={t('valueHint', { currency })}
          state={state}
          inputMode="decimal"
        />
        <TextField
          name="maxDiscount"
          label={t('maxDiscount', { currency })}
          hint={t('maxDiscountHint')}
          state={state}
          inputMode="decimal"
        />
        <TextField
          name="minBasket"
          label={t('minBasket', { currency })}
          state={state}
          inputMode="decimal"
        />
        <TextField
          name="days"
          label={t('days')}
          hint={t('daysHint', { max: maxDays })}
          state={state}
          inputMode="numeric"
          defaultValue="30"
        />
        <TextField
          name="usageLimit"
          label={t('usageLimit')}
          hint={t('usageLimitHint')}
          state={state}
          inputMode="numeric"
        />
      </div>
      <CheckboxField name="listed" label={t('listed')} state={state} defaultChecked />
      <div>
        <SubmitButton>{t('create')}</SubmitButton>
      </div>
    </form>
  );
}
