'use client';

import { Alert, Button, Card } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { recoveryAction } from '../../server/actions/digital';
import { FormAlert, SubmitButton } from '../form-parts';

/**
 * Hesabın satıcı tarafından geri alındığı bildirimi (ADR-0040): bekleme süresi bitene kadar.
 * Satıcının kazancı bırakılmaz, destek ekibi inceler. Geri alınamaz: onay ister.
 */
export function RecoveryReport({
  orderId,
  releaseAt,
}: {
  readonly orderId: string;
  readonly releaseAt: string;
}) {
  const t = useTranslations('web.digital.recovery');
  const [confirming, setConfirming] = useState(false);
  const [state, action] = useActionState(
    async (): Promise<FormState> => recoveryAction(orderId),
    IDLE as FormState,
  );
  return (
    <Card className="flex flex-col gap-2" data-testid="recovery-report">
      <h2 className="font-semibold">{t('title')}</h2>
      <p className="text-sm text-muted-foreground">{t('hint', { date: releaseAt })}</p>
      {confirming ? (
        <form action={action} className="flex flex-col gap-2">
          <Alert tone="warning">{t('confirm')}</Alert>
          <FormAlert state={state} />
          <div className="flex gap-2">
            <SubmitButton variant="outline" data-testid="recovery-confirm">
              {t('submit')}
            </SubmitButton>
            <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
              {t('cancel')}
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="self-start"
          onClick={() => setConfirming(true)}
          data-testid="recovery-report-open"
        >
          {t('open')}
        </Button>
      )}
    </Card>
  );
}
