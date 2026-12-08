'use client';

import { IDLE, type FormState } from '@argus/bff';
import type { ButtonProps } from '@argus/ui';
import { useActionState } from 'react';
import { FormAlert, SubmitButton } from './form-parts';

/** Tek düğmeli eylem (onayla, kaldır, kapat); sonuç mesajı düğmenin altında. */
export function ActionButton({
  action,
  label,
  variant,
  size,
  hint,
  testId,
}: {
  readonly action: () => Promise<FormState>;
  readonly label: string;
  readonly variant?: ButtonProps['variant'];
  readonly size?: ButtonProps['size'];
  readonly hint?: string;
  readonly testId?: string;
}) {
  const [state, run] = useActionState<FormState>(action, IDLE);
  return (
    <form action={run} className="flex flex-col gap-2" data-testid={testId}>
      <div>
        <SubmitButton variant={variant} size={size}>
          {label}
        </SubmitButton>
      </div>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      <FormAlert state={state} />
    </form>
  );
}
