'use client';

import { IDLE, type FormState } from '@argus/bff';
import { Alert, Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { cancelMfaAction, loginAction, mfaAction, type LoginData } from '../server/actions/auth';
import { FormAlert, SubmitButton, TextField } from './form-parts';

export function LoginForm({ next }: { readonly next?: string | undefined }) {
  const t = useTranslations('admin.login');
  const [state, action] = useActionState<FormState<LoginData>, FormData>(loginAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <FormAlert state={state} />
      {state.data?.securityUrl ? (
        <a
          href={state.data.securityUrl}
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          data-testid="open-security"
        >
          {t('openSecurity')}
        </a>
      ) : null}
      <TextField
        name="email"
        type="email"
        autoComplete="username"
        label={t('email')}
        state={state}
        required
      />
      <TextField
        name="password"
        type="password"
        autoComplete="current-password"
        label={t('password')}
        state={state}
        required
      />
      <SubmitButton>{t('submit')}</SubmitButton>
    </form>
  );
}

export function MfaForm({ next }: { readonly next?: string | undefined }) {
  const t = useTranslations('admin.login');
  const [state, action] = useActionState<FormState, FormData>(mfaAction, IDLE);
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-4" noValidate>
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <FormAlert state={state} />
        <TextField
          name="code"
          label={t('code')}
          state={state}
          autoComplete="one-time-code"
          inputMode="text"
          autoFocus
          required
        />
        <SubmitButton>{t('verify')}</SubmitButton>
      </form>
      <form action={cancelMfaAction}>
        <Button type="submit" variant="ghost" className="w-full">
          {t('back')}
        </Button>
      </form>
    </div>
  );
}

export function NoticeAlert({ children }: { readonly children: string }) {
  return <Alert tone="info">{children}</Alert>;
}
