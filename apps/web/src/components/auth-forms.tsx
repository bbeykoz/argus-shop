'use client';

import { LEGAL_SLUGS, type LegalDocumentType } from '@argus/types';
import { Alert, buttonVariants, Label } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useEffect, useState, type ReactNode } from 'react';
import { Link } from '../i18n/navigation';
import { IDLE, type FormState } from '@argus/bff';
import { LIMITS } from '../lib/limits';
import {
  cancelMfaAction,
  forgotPasswordAction,
  loginAction,
  mfaAction,
  registerAction,
  resetPasswordAction,
  verifyEmailAction,
} from '../server/actions/auth';
import { FormAlert, SubmitButton, TextField } from './form-parts';

/** Onay kutusu yazısındaki yasal metin bağlantısı: yeni sekmede, form doldurulurken kaybolmaz. */
function LegalLink({
  type,
  children,
}: {
  readonly type: LegalDocumentType;
  readonly children: ReactNode;
}) {
  return (
    <Link
      href={{ pathname: '/legal/[slug]', params: { slug: LEGAL_SLUGS[type] } }}
      target="_blank"
      className="text-primary underline underline-offset-2"
    >
      {children}
    </Link>
  );
}

export function Checkbox({
  name,
  label,
  error,
  required,
}: {
  readonly name: string;
  readonly label: ReactNode;
  readonly error?: string | undefined;
  readonly required?: boolean;
}) {
  const id = `field-${name}`;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-start gap-2">
        <input
          id={id}
          type="checkbox"
          name={name}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--argus-primary)]"
        />
        <Label htmlFor={id} className="font-normal leading-snug">
          {label}
        </Label>
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Üyelik onayları: koşullar zorunlu, kampanya izni isteğe bağlı ve kapalı gelir. */
export function ConsentFields({ termsError }: { readonly termsError: string | undefined }) {
  const t = useTranslations('web.auth.register');
  return (
    <>
      <Checkbox
        name="acceptTerms"
        label={t.rich('acceptTerms', {
          terms: (chunks) => <LegalLink type="TERMS">{chunks}</LegalLink>,
          privacy: (chunks) => <LegalLink type="PRIVACY_NOTICE">{chunks}</LegalLink>,
        })}
        error={termsError}
        required
      />
      <Checkbox
        name="marketingOptIn"
        label={t.rich('marketing', {
          consent: (chunks) => <LegalLink type="MARKETING_CONSENT">{chunks}</LegalLink>,
        })}
      />
    </>
  );
}

export function RegisterForm({ inviteCode }: { readonly inviteCode?: string }) {
  const t = useTranslations('web.auth.register');
  const tNav = useTranslations('web.nav');
  const [state, action] = useActionState<FormState<{ email: string }>, FormData>(
    registerAction,
    IDLE,
  );
  if (state.status === 'success' && state.data) {
    return (
      <Alert tone="success" data-testid="register-sent">
        <p className="font-semibold">{t('sentTitle')}</p>
        <p>{t('sentBody', { email: state.data.email })}</p>
      </Alert>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      <FormAlert state={state} />
      {inviteCode ? <input type="hidden" name="inviteCode" value={inviteCode} /> : null}
      <TextField
        name="displayName"
        label={t('displayName')}
        hint={t('displayNameHint')}
        state={state}
        autoComplete="nickname"
        required
        minLength={2}
        maxLength={50}
      />
      <TextField
        name="email"
        type="email"
        label={t('email')}
        state={state}
        autoComplete="email"
        required
      />
      <TextField
        name="password"
        type="password"
        label={t('password')}
        hint={t('passwordHint', { min: LIMITS.passwordMinLength })}
        state={state}
        autoComplete="new-password"
        required
        minLength={LIMITS.passwordMinLength}
        maxLength={LIMITS.passwordMaxLength}
      />
      <ConsentFields termsError={state.fields?.acceptTerms} />
      <SubmitButton>{t('submit')}</SubmitButton>
      <p className="text-sm text-muted-foreground">
        {t('haveAccount')}{' '}
        <Link href="/login" className="font-medium text-primary underline-offset-4 hover:underline">
          {tNav('login')}
        </Link>
      </p>
    </form>
  );
}

export function LoginForm({
  next,
  shortName = false,
}: {
  readonly next?: string;
  /** Deneme sunucusunda e-posta yerine kısa ad da yazılabilir (ADR-0109). */
  readonly shortName?: boolean;
}) {
  const t = useTranslations('web.auth.login');
  const tNav = useTranslations('web.nav');
  const [state, action] = useActionState<FormState, FormData>(loginAction, IDLE);
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormAlert state={state} />
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <TextField
        name="email"
        type={shortName ? 'text' : 'email'}
        label={t('email')}
        state={state}
        autoComplete="username"
        required
      />
      <TextField
        name="password"
        type="password"
        label={t('password')}
        state={state}
        autoComplete="current-password"
        required
      />
      <SubmitButton>{t('submit')}</SubmitButton>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <Link href="/forgot-password" className="text-primary underline-offset-4 hover:underline">
          {t('forgot')}
        </Link>
        <span className="text-muted-foreground">
          {t('noAccount')}{' '}
          <Link
            href="/register"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {tNav('register')}
          </Link>
        </span>
      </div>
    </form>
  );
}

export function MfaForm({ next }: { readonly next?: string }) {
  const t = useTranslations('web.auth.mfa');
  const [state, action] = useActionState<FormState, FormData>(mfaAction, IDLE);
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-4">
        <FormAlert state={state} />
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <TextField
          name="code"
          label={t('code')}
          state={state}
          autoComplete="one-time-code"
          inputMode="text"
          required
          minLength={6}
          maxLength={20}
          autoFocus
        />
        <SubmitButton>{t('submit')}</SubmitButton>
      </form>
      <form action={cancelMfaAction}>
        <button type="submit" className={buttonVariants({ variant: 'link', className: 'px-0' })}>
          {t('back')}
        </button>
      </form>
    </div>
  );
}

/** Tek kullanımlık token URL parçasında (#token=…) gelir: sunucuya ve loglara gitmez. */
export function useFragmentToken(): string | null | undefined {
  const [token, setToken] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const value = new URLSearchParams(window.location.hash.slice(1)).get('token');
    // Token adres çubuğundan ve geçmişten silinir.
    if (value) window.history.replaceState(null, '', window.location.pathname);
    setToken(value);
  }, []);
  return token;
}

export function VerifyEmail() {
  const t = useTranslations('web.auth.verifyEmail');
  const tNav = useTranslations('web.nav');
  const token = useFragmentToken();
  const [state, setState] = useState<FormState>(IDLE);
  useEffect(() => {
    if (!token) return;
    let active = true;
    void verifyEmailAction(token).then((result) => {
      if (active) setState(result);
    });
    return () => {
      active = false;
    };
  }, [token]);

  if (token === null) return <Alert tone="danger">{t('missing')}</Alert>;
  if (token === undefined || state.status === 'idle') {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('verifying')}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4" data-testid={`verify-${state.status}`}>
      <FormAlert state={state} />
      {state.status === 'success' ? (
        <Link href="/login" className={buttonVariants()}>
          {tNav('login')}
        </Link>
      ) : null}
    </div>
  );
}

export function ForgotPasswordForm() {
  const t = useTranslations('web.auth.forgot');
  const [state, action] = useActionState<FormState, FormData>(forgotPasswordAction, IDLE);
  if (state.status === 'success') return <FormAlert state={state} />;
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormAlert state={state} />
      <TextField
        name="email"
        type="email"
        label={t('email')}
        state={state}
        autoComplete="email"
        required
      />
      <SubmitButton>{t('submit')}</SubmitButton>
    </form>
  );
}

export function ResetPasswordForm() {
  const t = useTranslations('web.auth.reset');
  const tNav = useTranslations('web.nav');
  const tForgot = useTranslations('web.auth.forgot');
  const tRegister = useTranslations('web.auth.register');
  const token = useFragmentToken();
  const [state, action] = useActionState<FormState, FormData>(resetPasswordAction, IDLE);

  if (token === null) {
    return (
      <div className="flex flex-col gap-4">
        <Alert tone="danger">{t('missing')}</Alert>
        <Link href="/forgot-password" className={buttonVariants({ variant: 'outline' })}>
          {tForgot('title')}
        </Link>
      </div>
    );
  }
  if (state.status === 'success') {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert state={state} />
        <Link href="/login" className={buttonVariants()}>
          {tNav('login')}
        </Link>
      </div>
    );
  }
  return (
    <form action={action} className="flex flex-col gap-4">
      <FormAlert state={state} />
      <input type="hidden" name="token" value={token ?? ''} />
      <TextField
        name="password"
        type="password"
        label={t('password')}
        hint={tRegister('passwordHint', { min: LIMITS.passwordMinLength })}
        state={state}
        autoComplete="new-password"
        required
        minLength={LIMITS.passwordMinLength}
        maxLength={LIMITS.passwordMaxLength}
      />
      <SubmitButton disabled={!token}>{t('submit')}</SubmitButton>
    </form>
  );
}
