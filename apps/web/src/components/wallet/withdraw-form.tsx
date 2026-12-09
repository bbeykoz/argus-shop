'use client';

import { formatAmountInput } from '@argus/i18n/client';
import type { Currency, Locale } from '@argus/types';
import { Card } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import type { WithdrawalView } from '../../lib/wallet';
import { requestWithdrawalAction } from '../../server/actions/wallet';
import { FormAlert, SubmitButton, TextField } from '../form-parts';

/**
 * Para çekme formu. Anahtar sayfa her çizildiğinde yenilenir; sayfa `key` ile yeniden kurar,
 * böylece başarılı talepten sonra yeni talep yeni anahtarla gider.
 */
export function WithdrawForm(props: {
  readonly currency: Currency;
  readonly locale: Locale;
  readonly idempotencyKey: string;
  /** Çekilebilecek en yüksek tutar (alt birim); öneri olarak alana yazılır. */
  readonly maxMinor: number;
  readonly hint: string;
}) {
  const t = useTranslations('web.wallet');
  const [state, action] = useActionState(
    requestWithdrawalAction.bind(null, props.currency),
    IDLE as FormState<WithdrawalView>,
  );
  return (
    <Card className="flex flex-col gap-3" data-testid="withdraw-form">
      <h2 className="font-semibold">{t('withdraw.title')}</h2>
      <form action={action} className="flex flex-col gap-3">
        <input type="hidden" name="idempotencyKey" value={props.idempotencyKey} />
        <TextField
          name="amount"
          label={t('withdraw.amount', { currency: props.currency })}
          hint={props.hint}
          state={state}
          inputMode="decimal"
          autoComplete="off"
          required
          defaultValue={formatAmountInput(props.maxMinor, props.currency, props.locale)}
          data-testid="withdraw-amount"
        />
        <FormAlert state={state} />
        <SubmitButton className="self-start" data-testid="withdraw-submit">
          {t('withdraw.submit')}
        </SubmitButton>
      </form>
    </Card>
  );
}
