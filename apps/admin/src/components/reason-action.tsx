'use client';

import { IDLE, type FormState } from '@argus/bff';
import type { ButtonProps } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { FormAlert, SubmitButton, TextareaField } from './form-parts';

/**
 * Gerekçe isteyen tek düğmeli eylem (ayar sıfırlama ve geri alma, ADR-0064; yorum gizleme,
 * ADR-0065). Alan adı ve etiketi verilmezse ayar ekranının "gerekçe" alanıdır.
 */
export function ReasonAction({
  action,
  label,
  hint,
  variant,
  size = 'sm',
  disabled,
  field = 'reason',
  fieldLabel,
  fieldHint,
  testId,
}: {
  readonly action: (state: FormState, form: FormData) => Promise<FormState>;
  readonly label: string;
  readonly hint?: string;
  readonly variant?: ButtonProps['variant'];
  readonly size?: ButtonProps['size'];
  readonly disabled?: boolean;
  readonly field?: string;
  readonly fieldLabel?: string;
  readonly fieldHint?: string;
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
          name={field}
          label={fieldLabel ?? t('reason')}
          hint={fieldHint ?? t('reasonHint')}
          state={state}
          rows={2}
        />
      )}
      <div>
        <SubmitButton variant={variant} size={size} disabled={disabled}>
          {label}
        </SubmitButton>
      </div>
    </form>
  );
}
