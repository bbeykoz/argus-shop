'use client';

import { IDLE, type FormState } from '@argus/bff';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import {
  addPhishingDomainAction,
  decidePhishingAction,
  takedownPhishingAction,
} from '../../server/actions/phishing';
import {
  CheckboxField,
  FormAlert,
  initial,
  SelectField,
  SubmitButton,
  TextareaField,
  TextField,
} from '../form-parts';

/** Görevli girişi (dış ihbar): istenirse aynı anda doğrulanır ve mesajlarda engellenir. */
export function AddDomainForm({ market }: { readonly market: string }) {
  const t = useTranslations('admin.phishing');
  const [state, action] = useActionState<FormState, FormData>(
    addPhishingDomainAction.bind(null, market),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="phishing-add">
      <FormAlert state={state} />
      <TextField
        name="domain"
        label={t('form.domain')}
        hint={t('form.domainHint')}
        state={state}
        defaultValue={initial(state, 'domain')}
      />
      <TextareaField
        name="note"
        label={t('form.note')}
        hint={t('form.noteHint')}
        state={state}
        rows={3}
        defaultValue={initial(state, 'note')}
      />
      <CheckboxField name="confirm" label={t('form.confirm')} state={state} />
      <div>
        <SubmitButton>{t('form.add')}</SubmitButton>
      </div>
    </form>
  );
}

/** Doğrulama veya ret; doğrulanan alan adı en geç bir dakikada bütün örneklerde engellenir. */
export function DecisionForm({
  market,
  domainId,
  current,
}: {
  readonly market: string;
  readonly domainId: string;
  readonly current: 'NEW' | 'CONFIRMED' | 'DISMISSED';
}) {
  const t = useTranslations('admin.phishing');
  const [state, action] = useActionState<FormState, FormData>(
    decidePhishingAction.bind(null, market, domainId),
    IDLE,
  );
  return (
    <form action={action} className="flex flex-col gap-3" noValidate data-testid="phishing-decide">
      <FormAlert state={state} />
      <SelectField
        name="decision"
        label={t('form.decision')}
        state={state}
        defaultValue={current === 'CONFIRMED' ? 'DISMISSED' : 'CONFIRMED'}
      >
        <option value="CONFIRMED">{t('form.confirmOption')}</option>
        <option value="DISMISSED">{t('form.dismissOption')}</option>
      </SelectField>
      <TextareaField
        name="note"
        label={t('form.decisionNote')}
        state={state}
        rows={3}
        defaultValue={initial(state, 'note')}
      />
      <div>
        <SubmitButton>{t('form.decide')}</SubmitButton>
      </div>
    </form>
  );
}

export function TakedownForm({
  market,
  domainId,
}: {
  readonly market: string;
  readonly domainId: string;
}) {
  const t = useTranslations('admin.phishing');
  const [state, action] = useActionState<FormState, FormData>(
    takedownPhishingAction.bind(null, market, domainId),
    IDLE,
  );
  return (
    <form
      action={action}
      className="flex flex-col gap-3"
      noValidate
      data-testid="phishing-takedown"
    >
      <FormAlert state={state} />
      <SelectField
        name="status"
        label={t('form.takedownStatus')}
        state={state}
        defaultValue="REQUESTED"
      >
        <option value="REQUESTED">{t('takedown.REQUESTED')}</option>
        <option value="DONE">{t('takedown.DONE')}</option>
      </SelectField>
      <TextareaField
        name="note"
        label={t('form.takedownNote')}
        state={state}
        rows={3}
        defaultValue={initial(state, 'note')}
      />
      <div>
        <SubmitButton>{t('form.saveTakedown')}</SubmitButton>
      </div>
    </form>
  );
}
