'use client';

import { Alert, Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { IDLE, type FormState } from '@argus/bff';
import {
  regenerateRecoveryCodesAction,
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

/** Yedek kodlar bir kez gösterilir; veritabanında yalnızca özetleri kalır. */
function RecoveryCodes({ codes }: { readonly codes: readonly string[] }) {
  const t = useTranslations('web.security');
  return (
    <Alert tone="success" className="flex flex-col gap-3" data-testid="recovery-codes">
      <p className="font-semibold">{t('recoveryTitle')}</p>
      <p>{t('recoveryBody')}</p>
      <ul className="grid grid-cols-2 gap-1 font-mono text-sm">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
    </Alert>
  );
}

/** Kalan yedek kod sayısı ve yenileme (T3-2): parola ve ikinci faktörle, eskiler geçersiz olur. */
export function RecoveryCodesRegenerate({ remaining }: { readonly remaining: number | null }) {
  const t = useTranslations('web.security');
  const [state, action] = useActionState<
    FormState<{ readonly recoveryCodes: readonly string[] }>,
    FormData
  >(regenerateRecoveryCodesAction, IDLE);
  if (state.status === 'success' && state.data)
    return <RecoveryCodes codes={state.data.recoveryCodes} />;
  return (
    <div className="flex flex-col gap-2">
      {remaining === null ? null : (
        <p className="text-sm" data-testid="recovery-remaining">
          {t('recoveryRemaining', { count: remaining })}
        </p>
      )}
      {remaining !== null && remaining <= RECOVERY_LOW ? (
        <Alert tone="warning">{t('recoveryLow')}</Alert>
      ) : null}
      <details>
        <summary className="cursor-pointer text-sm font-medium">{t('regenerate')}</summary>
        <form action={action} className="flex flex-col gap-4 pt-4">
          <p className="text-sm text-muted-foreground">{t('regenerateBody')}</p>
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
          <SubmitButton className="self-start">{t('regenerateSubmit')}</SubmitButton>
        </form>
      </details>
    </div>
  );
}

/** Bu sayıda veya daha az kod kalınca yenileme önerilir. */
const RECOVERY_LOW = 2;

/** İki adımlı doğrulamayı açma: anahtar → uygulamadaki kod → yedek kodlar. */
export function TotpEnable() {
  const t = useTranslations('web.security');
  const [state, action] = useActionState<FormState<TotpSetup>, FormData>(totpStep, IDLE);
  const setup = state.data;

  if (setup?.recoveryCodes) return <RecoveryCodes codes={setup.recoveryCodes} />;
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
