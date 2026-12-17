'use client';

import { IDLE, type FormState } from '@argus/bff';
import type { ButtonProps } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormAlert, SubmitButton, TextareaField } from '../form-parts';

/** Gerekçe isteyen tek düğmeli eylem (sıfırla, geri al; ADR-0064). */
export function ReasonAction({
  action,
  label,
  hint,
  variant,
  disabled,
  testId,
}: {
  readonly action: (state: FormState, form: FormData) => Promise<FormState>;
  readonly label: string;
  readonly hint?: string;
  readonly variant?: ButtonProps['variant'];
  readonly disabled?: boolean;
  readonly testId?: string;
}) {
  const t = useTranslations('admin.settings');
  const [state, run] = useActionState<FormState, FormData>(action, IDLE);
  return (
    <form action={run} className="flex flex-col gap-2" noValidate data-testid={testId}>
      <FormAlert state={state} />
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {disabled ? null : (
        <TextareaField
          name="reason"
          label={t('reason')}
          hint={t('reasonHint')}
          state={state}
          rows={2}
        />
      )}
      <div>
        <SubmitButton variant={variant} size="sm" disabled={disabled}>
          {label}
        </SubmitButton>
      </div>
    </form>
  );
}
