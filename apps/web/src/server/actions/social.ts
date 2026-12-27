'use server';

import { normalizeInviteCode, safeRedirectUrl } from '@argus/config';
import { isSocialProvider, type Locale } from '@argus/types';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { raw, safeNext, text, type FormState } from '@argus/bff';
import { serverEnv } from '../../env';
import { socialStateCookie, socialTicketCookie } from '../../lib/social-cookie';
import { api } from '../api';
import { failure, refreshPages } from '../form';
import { finishLogin, localePath, type LoginResponse } from '../login';
import { socialState, socialTicket } from '../social';

/** Google / Apple ile giriş (rakip 3a, ADR-0121). */

interface PendingResponse {
  readonly step: 'signup' | 'link';
  readonly provider: 'google' | 'apple';
  readonly ticket: string;
  readonly email: string;
  readonly name: string | null;
  readonly hasPassword: boolean;
  readonly expiresIn: number;
}

async function error(key: 'errors.socialFailed' | 'errors.socialExpired'): Promise<FormState> {
  const t = await getTranslations('auth');
  return { status: 'error', message: t(key) };
}

async function write(cookie: ReturnType<typeof socialStateCookie>): Promise<void> {
  (await cookies()).set(cookie.name, cookie.value, cookie.options);
}

/** Düğme: sağlayıcının onay sayfasına gider. */
export async function socialStartAction(_: FormState, form: FormData): Promise<FormState> {
  const provider = form.get('provider');
  if (!isSocialProvider(provider)) return error('errors.socialFailed');
  const result = await api<{ readonly state: string; readonly url: string }>(
    '/v1/auth/social/start',
    { method: 'POST', auth: false, body: { provider, locale: (await getLocale()) as Locale } },
  );
  if (!result.ok) return failure(result.error);
  const url = safeRedirectUrl(result.data.url);
  if (!url) return error('errors.socialFailed');
  const next = safeNext(form.get('next'), '');
  const invite = normalizeInviteCode(form.get('inviteCode'));
  await write(
    socialStateCookie(serverEnv().cookieSecure, {
      state: result.data.state,
      ...(next ? { next } : {}),
      ...(invite ? { invite } : {}),
    }),
  );
  redirect(url);
}

/** Sağlayıcıdan dönüş: giriş biter ya da üyelik / bağlama formuna geçilir. */
export async function socialCompleteAction(code: string, state: string): Promise<FormState> {
  const secure = serverEnv().cookieSecure;
  const started = await socialState();
  await write(socialStateCookie(secure, null));
  // Akışı bu tarayıcı başlatmadıysa kullanıcı başkasının hesabına sokulmaya çalışılıyor olabilir.
  if (!started || started.state !== state) return error('errors.socialExpired');
  const result = await api<LoginResponse | PendingResponse>('/v1/auth/social/complete', {
    method: 'POST',
    auth: false,
    body: { code, state },
  });
  if (!result.ok) return failure(result.error);
  if (!('step' in result.data)) return finishLogin(result.data, started.next);
  const { expiresIn, ...pending } = result.data;
  await write(
    socialTicketCookie(
      secure,
      {
        ...pending,
        ...(started.next ? { next: started.next } : {}),
        ...(started.invite ? { invite: started.invite } : {}),
      },
      expiresIn,
    ),
  );
  redirect(`${await localePath(pending.step === 'link' ? '/login' : '/register')}?step=social`);
}

export async function socialRegisterAction(_: FormState, form: FormData): Promise<FormState> {
  const pending = await socialTicket();
  if (!pending) return error('errors.socialExpired');
  const displayName = text(form, 'displayName') ?? '';
  const result = await api<LoginResponse>('/v1/auth/social/register', {
    method: 'POST',
    auth: false,
    body: {
      ticket: pending.ticket,
      displayName,
      acceptTerms: form.get('acceptTerms') === 'on',
      marketingOptIn: form.get('marketingOptIn') === 'on',
      locale: await getLocale(),
      ...(pending.invite ? { inviteCode: pending.invite } : {}),
    },
  });
  if (!result.ok) return failure(result.error, { displayName });
  await write(socialTicketCookie(serverEnv().cookieSecure, null));
  return finishLogin(result.data, pending.next);
}

export async function socialLinkAction(_: FormState, form: FormData): Promise<FormState> {
  const pending = await socialTicket();
  if (!pending) return error('errors.socialExpired');
  const result = await api<LoginResponse>('/v1/auth/social/link', {
    method: 'POST',
    auth: false,
    body: { ticket: pending.ticket, password: raw(form, 'password') },
  });
  if (!result.ok) return failure(result.error);
  await write(socialTicketCookie(serverEnv().cookieSecure, null));
  return finishLogin(result.data, pending.next);
}

export async function socialCancelAction(): Promise<void> {
  await write(socialTicketCookie(serverEnv().cookieSecure, null));
  redirect(await localePath('/login'));
}

export async function socialUnlinkAction(_: FormState, form: FormData): Promise<FormState> {
  const provider = form.get('provider');
  if (!isSocialProvider(provider)) return error('errors.socialFailed');
  const result = await api(`/v1/me/social-accounts/${provider}`, { method: 'DELETE' });
  if (!result.ok) return failure(result.error);
  refreshPages();
  return { status: 'idle' };
}

/** Geliştirme onay sayfası: kodu üretir ve gerçek sağlayıcı gibi geri döner. */
export async function devSocialConsentAction(_: FormState, form: FormData): Promise<FormState> {
  const values = { email: text(form, 'email') ?? '', name: text(form, 'name') ?? '' };
  const result = await api<{ readonly code: string }>('/v1/dev/social/consent', {
    method: 'POST',
    auth: false,
    body: {
      provider: form.get('provider'),
      email: values.email,
      ...(values.name ? { name: values.name } : {}),
      nonce: raw(form, 'nonce'),
      codeChallenge: raw(form, 'challenge'),
    },
  });
  if (!result.ok) return failure(result.error, values);
  const query = new URLSearchParams({ code: result.data.code, state: raw(form, 'state') });
  redirect(`${await localePath('/login/callback')}?${query.toString()}`);
}
