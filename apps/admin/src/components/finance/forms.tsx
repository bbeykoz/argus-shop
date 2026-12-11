'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { noteAction } from '../../server/actions/finance';
import { FormAlert, initial, SubmitButton, TextareaField } from '../form-parts';

type NoteKind = 'withdrawalReject' | 'commandResolve' | 'issueResolve';

/**
 * Not isteyen finans eylemi (ADR-0053): çekim reddi (gerekçe satıcıya gösterilir), başarısız
 * komutu elle çözüldü işaretleme ve mutabakat farkını kapatma (not denetim kaydında kalır).
 */
export function FinanceNoteForm({
  kind,
  market,
  id,
}: {
  readonly kind: NoteKind;
  readonly market: string;
  readonly id: string;
}) {
  const t = useTranslations(`admin.finance.forms.${kind}`);
  const [state, action] = useActionState<FormState, FormData>(
    noteAction.bind(null, kind, market, id),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid={`form-${kind}`}>
      <FormAlert state={state} />
      <TextareaField
        name="note"
        label={t('note')}
        hint={t('hint')}
        state={state}
        rows={2}
        defaultValue={initial(state, 'note')}
      />
      <div>
        <SubmitButton variant="outline">{t('submit')}</SubmitButton>
      </div>
    </form>
  );
}
