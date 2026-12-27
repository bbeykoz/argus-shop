'use client';

import { IDLE, type FormState } from '@argus/bff';
import type { SocialProviderName } from '@argus/types';
import { Alert, buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useActionState, useEffect, useRef, useState, useTransition } from 'react';
import { Link } from '../../i18n/navigation';
import { SOCIAL_LABELS } from '../../lib/social-cookie';
import {
  devSocialConsentAction,
  socialCancelAction,
  socialCompleteAction,
  socialLinkAction,
  socialRegisterAction,
} from '../../server/actions/social';
import { ConsentFields } from '../auth-forms';
import { FormAlert, SubmitButton, TextField } from '../form-parts';

/** Sağlayıcıdan dönüş: kod bir kez, sayfa açılınca gönderilir. */
export function SocialCallback({ code, state }: { readonly code: string; readonly state: string }) {
  const t = useTranslations('web.auth.social.callback');
  const [result, setResult] = useState<FormState>(IDLE);
  const [, startTransition] = useTransition();
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    startTransition(async () => {
      setResult(await socialCompleteAction(code, state));
    });
  }, [code, state]);

  if (result.status !== 'error') {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {t('working')}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-4" data-testid="social-error">
      <FormAlert state={result} />
      <Link href="/login" className={buttonVariants()}>
        {t('back')}
      </Link>
    </div>
  );
}

function CancelButton() {
  const t = useTranslations('web.auth.social');
  return (
    <form action={socialCancelAction}>
      <button type="submit" className={buttonVariants({ variant: 'link', className: 'px-0' })}>
        {t('cancel')}
      </button>
    </form>
  );
}

/** Yeni üyelik: ad ve onaylar; e-posta sağlayıcıda doğrulandı, şifre istenmez. */
export function SocialRegisterForm({ name }: { readonly name: string | null }) {
  const t = useTranslations('web.auth.social.signup');
  const tRegister = useTranslations('web.auth.register');
  const [state, action] = useActionState<FormState, FormData>(socialRegisterAction, IDLE);
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-4" noValidate data-testid="social-signup">
        <FormAlert state={state} />
        <TextField
          name="displayName"
          label={tRegister('displayName')}
          hint={tRegister('displayNameHint')}
          state={state}
          defaultValue={name?.slice(0, 50) ?? ''}
          autoComplete="nickname"
          required
          minLength={2}
          maxLength={50}
        />
        <ConsentFields termsError={state.fields?.acceptTerms} />
        <SubmitButton>{t('submit')}</SubmitButton>
      </form>
      <CancelButton />
    </div>
  );
}

/** Aynı e-postayla üyelik var: hesabın şifresi bir kez istenir. */
export function SocialLinkForm({
  provider,
  hasPassword,
}: {
  readonly provider: SocialProviderName;
  readonly hasPassword: boolean;
}) {
  const t = useTranslations('web.auth.social.link');
  const tLogin = useTranslations('web.auth.login');
  const [state, action] = useActionState<FormState, FormData>(socialLinkAction, IDLE);
  if (!hasPassword) {
    return (
      <div className="flex flex-col gap-4" data-testid="social-no-password">
        <Alert tone="info">{t('noPassword', { provider: SOCIAL_LABELS[provider] })}</Alert>
        <Link href="/forgot-password" className={buttonVariants()}>
          {t('setPassword')}
        </Link>
        <CancelButton />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-4" data-testid="social-link">
        <FormAlert state={state} />
        <TextField
          name="password"
          type="password"
          label={tLogin('password')}
          state={state}
          autoComplete="current-password"
          required
          autoFocus
        />
        <SubmitButton>{t('submit')}</SubmitButton>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <CancelButton />
        <Link href="/forgot-password" className="text-primary underline-offset-4 hover:underline">
          {tLogin('forgot')}
        </Link>
      </div>
    </div>
  );
}

/** Geliştirme onay ekranı (gerçekte sağlayıcının kendi sayfası). */
export function DevSocialForm({
  provider,
  state: flowState,
  nonce,
  challenge,
}: {
  readonly provider: SocialProviderName;
  readonly state: string;
  readonly nonce: string;
  readonly challenge: string;
}) {
  const t = useTranslations('web.auth.social');
  const [state, action] = useActionState<FormState, FormData>(devSocialConsentAction, IDLE);
  return (
    <div className="flex flex-col gap-4">
      <form action={action} className="flex flex-col gap-4">
        <FormAlert state={state} />
        <input type="hidden" name="provider" value={provider} />
        <input type="hidden" name="state" value={flowState} />
        <input type="hidden" name="nonce" value={nonce} />
        <input type="hidden" name="challenge" value={challenge} />
        <TextField
          name="email"
          type="email"
          label={t('dev.email')}
          state={state}
          autoComplete="off"
          required
        />
        <TextField
          name="name"
          label={t('dev.name')}
          state={state}
          autoComplete="off"
          maxLength={50}
        />
        <SubmitButton>{t('dev.submit')}</SubmitButton>
      </form>
      <Link
        href={{ pathname: '/login/callback', query: { error: 'access_denied' } }}
        className="text-sm text-primary underline-offset-4 hover:underline"
      >
        {t('cancel')}
      </Link>
    </div>
  );
}
