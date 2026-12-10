'use client';

import { Card, Field, fieldAria, Input, Textarea } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import { deliverAccountAction } from '../../server/actions/digital';
import { FormAlert, SubmitButton } from '../form-parts';

const INPUTS = [
  { name: 'login', required: true, type: 'text', autoComplete: 'off' },
  { name: 'password', required: true, type: 'password', autoComplete: 'new-password' },
  { name: 'email', required: false, type: 'text', autoComplete: 'off' },
  { name: 'emailPassword', required: false, type: 'password', autoComplete: 'new-password' },
] as const;

/**
 * Satıcı hesap bilgilerini iletir (ADR-0040/0041). Bilgiler şifreli saklanır; doğrudan devirde
 * alıcıya, aracılı devirde önce destek görevlisine açılır. Aracılı devirde görevli doğrulayana
 * kadar bilgiler yeniden gönderilerek düzeltilebilir (`resubmit`).
 */
export function AccountForm({
  orderId,
  mediated,
  resubmit,
}: {
  readonly orderId: string;
  readonly mediated: boolean;
  readonly resubmit: boolean;
}) {
  const t = useTranslations('web.digital.account');
  const [state, action] = useActionState(
    deliverAccountAction.bind(null, orderId),
    IDLE as FormState,
  );
  const fieldError = (name: string) => state.fields?.[name];

  return (
    <Card className="flex flex-col gap-3" data-testid="account-form">
      <h2 className="font-semibold">{resubmit ? t('updateTitle') : t('formTitle')}</h2>
      <p className="text-sm text-muted-foreground">
        {mediated ? t('mediatedHint') : t('directHint')}
      </p>
      <form action={action} className="flex flex-col gap-3">
        {INPUTS.map((input) => (
          <Field
            key={input.name}
            id={`account-${input.name}`}
            label={t(`fields.${input.name}`)}
            error={fieldError(input.name)}
          >
            <Input
              name={input.name}
              type={input.type}
              required={input.required}
              maxLength={200}
              autoComplete={input.autoComplete}
              defaultValue={input.type === 'password' ? undefined : state.values?.[input.name]}
              {...fieldAria(`account-${input.name}`, fieldError(input.name))}
              data-testid={`account-${input.name}`}
            />
          </Field>
        ))}
        <Field id="account-notes" label={t('fields.notes')} error={fieldError('notes')}>
          <Textarea
            name="notes"
            rows={3}
            maxLength={2000}
            defaultValue={state.values?.notes}
            {...fieldAria('account-notes', fieldError('notes'))}
          />
        </Field>
        <FormAlert state={state} />
        <SubmitButton variant="trust" data-testid="account-submit">
          {resubmit ? t('update') : mediated ? t('submitMediated') : t('submit')}
        </SubmitButton>
      </form>
    </Card>
  );
}
