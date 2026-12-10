'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { DECISION_OUTCOMES, type DecisionOutcome } from '../../lib/disputes';
import { decideDisputeAction } from '../../server/actions/disputes';
import {
  CheckboxField,
  FormAlert,
  initial,
  SelectField,
  SubmitButton,
  TextareaField,
  TextField,
} from '../form-parts';

/**
 * Hakem kararı (ADR-0046): sonuç, kısmi iadede tutar (ana birim), satıcıya dönen ürünün alıcıya
 * geri gönderilmesi ve iki tarafa iletilecek gerekçe. Sınırlar sayfada yazılı; API yeniden denetler.
 */
export function DecisionForm({
  market,
  orderId,
  canSendBack,
  limits,
  final,
}: {
  readonly market: string;
  readonly orderId: string;
  readonly canSendBack: boolean;
  /** Biçimlenmiş sınır metni (en çok iade, alıcıdan düşülecek kargo). */
  readonly limits: string;
  readonly final: boolean;
}) {
  const t = useTranslations('admin.disputes.decide');
  const to = useTranslations('admin.disputes.outcome');
  const [state, action] = useActionState<FormState, FormData>(
    decideDisputeAction.bind(null, market, orderId),
    IDLE,
  );
  const [outcome, setOutcome] = useState<DecisionOutcome | ''>(
    (initial(state, 'outcome') as DecisionOutcome) || '',
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="dispute-decision">
      <FormAlert state={state} />
      <SelectField
        name="outcome"
        label={t('outcome')}
        state={state}
        onChange={(event) => setOutcome(event.target.value as DecisionOutcome)}
      >
        <option value="">{t('choose')}</option>
        {DECISION_OUTCOMES.map((item) => (
          <option key={item} value={item}>
            {to(item)}
          </option>
        ))}
      </SelectField>
      {outcome === 'PARTIAL_REFUND' ? (
        <TextField
          name="refund"
          label={t('refund')}
          hint={limits}
          inputMode="decimal"
          state={state}
          defaultValue={initial(state, 'refund')}
        />
      ) : null}
      {canSendBack && outcome !== 'FULL_REFUND' ? (
        <CheckboxField name="sendBack" label={t('sendBack')} state={state} />
      ) : null}
      <TextareaField
        name="reason"
        label={t('reason')}
        hint={t('reasonHint')}
        state={state}
        rows={5}
        defaultValue={initial(state, 'reason')}
      />
      <p className="text-sm text-muted-foreground">
        {final ? t('finalNotice') : t('appealNotice')}
      </p>
      <div>
        <SubmitButton>{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}
