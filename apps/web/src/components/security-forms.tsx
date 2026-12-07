'use client';

import { Alert, Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE, type FormState } from '../lib/form-state';
import {
  sendPasswordResetAction,
  totpDisableAction,
  totpEnableAction,
  totpSetupAction,
  type TotpSetup,
} from '../server/actions/security';
import { FormAlert, SubmitButton, TextField } from './form-parts';

export function PasswordResetButton() {
  const t = useTranslations('web.security');
  const [state, action] = useActionState<FormState>(sendPasswordResetAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-3">
      <FormAlert state={state} />
      {state.status === 'success' ? null : (
        <SubmitButton variant="outline" className="self-start">
          {t('passwordReset')}
        </SubmitButton>
      )}
    </form>
  );
}

async function totpStep(
  previous: FormState<TotpSetup>,
  form: FormData,
): Promise<FormState<TotpSetup>> {
  return form.get('step') === 'setup' ? totpSetupAction() : totpEnableAction(previous, form);
}

/** İki adımlı doğrulamayı açma: anahtar → uygulamadaki kod → yedek kodlar. */
export function TotpEnable() {
  const t = useTranslations('web.security');
  const [state, action] = useActionState<FormState<TotpSetup>, FormData>(totpStep, IDLE);
  const setup = state.data;

  if (setup?.recoveryCodes) {
    return (
      <Alert tone="success" className="flex flex-col gap-3" data-testid="recovery-codes">
        <p className="font-semibold">{t('recoveryTitle')}</p>
        <p>{t('recoveryBody')}</p>
        <ul className="grid grid-cols-2 gap-1 font-mono text-sm">
          {setup.recoveryCodes.map((code) => (
            <li key={code}>{code}</li>
          ))}
        </ul>
      </Alert>
    );
  }
  if (!setup) {
    return (
      <form action={action} className="flex flex-col gap-3">
        <FormAlert state={state} />
        <input type="hidden" name="step" value="setup" />
        <SubmitButton variant="trust" className="self-start">
          {t('start')}
        </SubmitButton>
      </form>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormAlert state={state} />
      <p className="text-sm">{t('scan')}</p>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-medium">{t('secret')}</p>
        <code
          className="break-all rounded-md bg-muted px-3 py-2 font-mono text-sm"
          data-testid="totp-secret"
        >
          {setup.secret}
        </code>
        <a
          href={setup.otpauthUri}
          className="text-sm text-primary underline-offset-4 hover:underline"
        >
          {t('openApp')}
        </a>
      </div>
      <input type="hidden" name="step" value="enable" />
      <TextField
        name="code"
        label={t('code')}
        state={state}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        required
      />
      <SubmitButton className="self-start">{t('enable')}</SubmitButton>
    </form>
  );
}

export function TotpDisable() {
  const t = useTranslations('web.security');
  const [state, action] = useActionState<FormState, FormData>(totpDisableAction, IDLE);
  if (state.status === 'success') return <FormAlert state={state} />;
  return (
    <details>
      <summary className="cursor-pointer text-sm font-medium text-danger">{t('disable')}</summary>
      <form action={action} className="flex flex-col gap-4 pt-4">
        <FormAlert state={state} />
        <TextField
          name="password"
          type="password"
          label={t('password')}
          state={state}
          autoComplete="current-password"
          required
        />
        <TextField
          name="code"
          label={t('code')}
          state={state}
          autoComplete="one-time-code"
          required
        />
        <Button type="submit" variant="danger" className="self-start">
          {t('disableSubmit')}
        </Button>
      </form>
    </details>
  );
}
