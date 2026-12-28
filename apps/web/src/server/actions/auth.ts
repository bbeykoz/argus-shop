'use server';

import { normalizeInviteCode, type InternalPath } from '@argus/config';
import type { Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import { loginEmail, raw, safeNext, text, type FormState, type TokenPair } from '@argus/bff';
import { serverEnv } from '../../env';
import { api, setSession } from '../api';
import { failure, success } from '../form';
import { mergeGuestCart } from '../guest-cart';
import { clearSession, mfaChallenge, setMfaChallenge } from '../session';

type LoginResponse =
  | (TokenPair & { readonly user: { readonly id: string } })
  | { readonly mfaRequired: true; readonly mfaToken: string; readonly expiresIn: number };

async function localePath(href: Exclude<InternalPath, `${string}[${string}`>): Promise<string> {
  return getPathname({ href, locale: (await getLocale()) as Locale });
}

export async function registerAction(
  _: FormState<{ email: string }>,
  form: FormData,
): Promise<FormState<{ email: string }>> {
  const values = { email: text(form, 'email') ?? '', displayName: text(form, 'displayName') ?? '' };
  const inviteCode = normalizeInviteCode(form.get('inviteCode'));
  const result = await api('/v1/auth/register', {
    method: 'POST',
    auth: false,
    body: {
      ...values,
      password: raw(form, 'password'),
      acceptTerms: form.get('acceptTerms') === 'on',
      marketingOptIn: form.get('marketingOptIn') === 'on',
      locale: await getLocale(),
      ...(inviteCode ? { inviteCode } : {}),
    },
  });
  if (!result.ok) return failure(result.error, values);
  return success(undefined, { email: values.email });
}

export async function loginAction(_: FormState, form: FormData): Promise<FormState> {
  const email = loginEmail(text(form, 'email') ?? '', serverEnv().trialLoginDomain);
  const result = await api<LoginResponse>('/v1/auth/login', {
    method: 'POST',
    auth: false,
    body: { email, password: raw(form, 'password') },
  });
  if (!result.ok) return failure(result.error, { email });
  if ('mfaRequired' in result.data) {
    await setMfaChallenge(result.data.mfaToken, result.data.expiresIn);
    // İkinci adım aynı sayfada; `next` korunur.
    const next = safeNext(form.get('next'), '');
    redirect(
      `${await localePath('/login')}?step=mfa${next ? `&next=${encodeURIComponent(next)}` : ''}`,
    );
  }
  await setSession(result.data);
  await mergeGuestCart();
  redirect(safeNext(form.get('next'), await localePath('/account')));
}

export async function mfaAction(_: FormState, form: FormData): Promise<FormState> {
  const mfaToken = await mfaChallenge();
  if (!mfaToken) {
    const t = await getTranslations('auth');
    return { status: 'error', message: t('errors.mfaExpired') };
  }
  const result = await api<TokenPair>('/v1/auth/login/mfa', {
    method: 'POST',
    auth: false,
    body: { mfaToken, code: text(form, 'code') ?? '' },
  });
  if (!result.ok) return failure(result.error);
  await setSession(result.data);
  await mergeGuestCart();
  redirect(safeNext(form.get('next'), await localePath('/account')));
}

export async function cancelMfaAction(): Promise<void> {
  await clearSession();
  redirect(await localePath('/login'));
}

/** Bağlantıdaki tek kullanımlık token (URL parçasından, istemci okur). */
export async function verifyEmailAction(token: string): Promise<FormState> {
  const result = await api('/v1/auth/verify-email', {
    method: 'POST',
    auth: false,
    body: { token },
  });
  if (!result.ok) return failure(result.error);
  const t = await getTranslations('web.auth.verifyEmail');
  return success(t('success'));
}

export async function forgotPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const email = text(form, 'email') ?? '';
  const result = await api('/v1/auth/password/forgot', {
    method: 'POST',
    auth: false,
    body: { email },
  });
  if (!result.ok) return failure(result.error, { email });
  const t = await getTranslations('web.auth.forgot');
  return success(t('sent'));
}

export async function resetPasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const result = await api('/v1/auth/password/reset', {
    method: 'POST',
    auth: false,
    body: { token: raw(form, 'token'), password: raw(form, 'password') },
  });
  if (!result.ok) return failure(result.error);
  // Parola değişince API tüm oturumları kapatır; bu cihazdaki çerezler de silinir.
  await clearSession();
  const t = await getTranslations('web.auth.reset');
  return success(t('success'));
}

export async function logoutAction(): Promise<void> {
  await api('/v1/auth/logout', { method: 'POST' });
  await clearSession();
  redirect(await localePath('/'));
}
