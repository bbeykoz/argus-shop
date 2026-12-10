'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { approveRiskAction, rejectRiskAction } from '../../server/actions/risk';
import { FormAlert, initial, SubmitButton, TextareaField } from '../form-parts';

/**
 * Risk kararı (ADR-0047): onay kazancı normal akışa bırakır (not isteğe bağlı); ret alıcıya tam
 * iade yapar ve ilanı kaldırır (gerekçe zorunlu, iç kayıt).
 */
export function RiskReviewForm({
  market,
  orderId,
  outcome,
}: {
  readonly market: string;
  readonly orderId: string;
  readonly outcome: 'approve' | 'reject';
}) {
  const t = useTranslations(`admin.risk.${outcome}`);
  const [state, action] = useActionState<FormState, FormData>(
    (outcome === 'approve' ? approveRiskAction : rejectRiskAction).bind(null, market, orderId),
    IDLE,
  );
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      noValidate
      data-testid={`risk-${outcome}`}
    >
      <FormAlert state={state} />
      <TextareaField
        name="note"
        label={t('note')}
        hint={t('hint')}
        state={state}
        rows={3}
        defaultValue={initial(state, 'note')}
      />
      <div>
        <SubmitButton variant={outcome === 'reject' ? 'outline' : undefined}>
          {t('submit')}
        </SubmitButton>
      </div>
    </form>
  );
}
