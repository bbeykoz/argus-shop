'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useActionState } from 'react';
import { FormAlert, SubmitButton } from '../form-parts';

/**
 * Arşivleme: önce açıklama ve onay düğmesi gösterilir (yanlışlıkla tıklamaya karşı). Kayıtlar
 * silinmez, arşivlenir (ADR-0010).
 */
export function ArchiveForm({
  action,
  label,
  confirm,
  submit,
  testId,
}: {
  readonly action: () => Promise<FormState>;
  readonly label: string;
  readonly confirm: string;
  readonly submit: string;
  readonly testId?: string;
}) {
  const [state, run] = useActionState<FormState>(action, IDLE);
  return (
    <details className="rounded-lg border border-danger/30 p-4" data-testid={testId}>
      <summary className="cursor-pointer text-sm font-medium text-danger">{label}</summary>
      <form action={run} className="mt-3 flex flex-col gap-3">
        <FormAlert state={state} />
        <p className="text-sm text-muted-foreground">{confirm}</p>
        <div>
          <SubmitButton variant="danger" size="sm">
            {submit}
          </SubmitButton>
        </div>
      </form>
    </details>
  );
}
