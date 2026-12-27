'use server';

import { loginEmail, raw, safeNext, text, type FormState, type TokenPair } from '@argus/bff';
import { localizedUrl } from '@argus/config';
import type { Locale } from '@argus/types';
import { getLocale, getTranslations } from 'next-intl/server';
import { serverEnv } from '../../env';
import { redirect } from '../../i18n/navigation';
import { isStaff, type Staff } from '../../lib/staff';
import { api, setSession } from '../api';
import { failure } from '../form';
import { clearSession, mfaChallenge, setMfaChallenge } from '../session';

/** Oturumlar sayfasında (site, Güvenlik) cihaz adı olarak görünür. */
const DEVICE_NAME = 'Argus Admin';

type LoginResponse =
  | (TokenPair & { readonly user: { readonly id: string } })
  | { readonly mfaRequired: true; readonly mfaToken: string; readonly expiresIn: number };

export interface LoginData {
  /** 2FA kapalı hesap: sitedeki Güvenlik sayfasının adresi. */
  readonly securityUrl?: string;
}

/** Bu adımda açılan oturumu API'de kapatır (çerez hiç yazılmadı). */
async function revoke(accessToken: string): Promise<void> {
  await api('/v1/auth/logout', { method: 'POST', token: accessToken });
}

async function errorMessage(key: 'twoFactorRequired' | 'notStaff' | 'expired'): Promise<string> {
  const t = await getTranslations('admin.login');
  return t(key);
}

/** Personelin oturumunu açar ve panele geçer; personel değilse oturum kapatılır. */
async function enter(tokens: TokenPair, form: FormData, locale: Locale): Promise<FormState<never>> {
  const me = await api<Staff>('/v1/me', { token: tokens.accessToken });
  if (!me.ok || !isStaff(me.data)) {
    await revoke(tokens.accessToken);
    await clearSession();
    return { status: 'error', message: await errorMessage('notStaff') };
  }
  await setSession(tokens);
  const next = safeNext(form.get('next'), '');
  if (next) return redirect({ href: next.replace(/^\/(tr|bg|en)/, '') || '/', locale });
  return redirect({ href: '/', locale });
}

/**
 * Birinci adım: e-posta ve şifre. Panel 2FA'sız oturum kabul etmez (ADR-0017): API 2FA
 * istemeden token verirse hesapta 2FA kapalıdır; oturum hemen kapatılır.
 */
export async function loginAction(
  _: FormState<LoginData>,
  form: FormData,
): Promise<FormState<LoginData>> {
  const env = serverEnv();
  const email = loginEmail(text(form, 'email') ?? '', env.trialLoginDomain);
  const locale = (await getLocale()) as Locale;
  const result = await api<LoginResponse>('/v1/auth/login', {
    method: 'POST',
    auth: false,
    body: { email, password: raw(form, 'password'), deviceName: DEVICE_NAME },
  });
  if (!result.ok) return failure(result.error, { email });
  if (!('mfaRequired' in result.data)) {
    // Deneme sunucusunda ikinci adım yok (ADR-0109); rol yine aranır.
    if (env.trialLoginDomain) return enter(result.data, form, locale);
    await revoke(result.data.accessToken);
    // Hesabın marketi bilinmiyor; varsayılan marketin sitesi (giriş iki markete de bakar).
    return {
      status: 'error',
      message: await errorMessage('twoFactorRequired'),
      values: { email },
      data: {
        securityUrl: localizedUrl(env.siteUrls[env.defaultMarket], locale, 'accountSecurity'),
      },
    };
  }
  await setMfaChallenge(result.data.mfaToken, result.data.expiresIn);
  const next = safeNext(form.get('next'), '');
  return redirect({
    href: { pathname: '/login', query: { step: 'mfa', ...(next ? { next } : {}) } },
    locale,
  });
}

/** İkinci adım: TOTP veya yedek kod. Personel değilse oturum açılmaz. */
export async function mfaAction(_: FormState, form: FormData): Promise<FormState> {
  const locale = (await getLocale()) as Locale;
  const mfaToken = await mfaChallenge();
  if (!mfaToken) return { status: 'error', message: await errorMessage('expired') };
  const result = await api<TokenPair>('/v1/auth/login/mfa', {
    method: 'POST',
    auth: false,
    body: { mfaToken, code: text(form, 'code') ?? '' },
  });
  if (!result.ok) return failure(result.error);
  return enter(result.data, form, locale);
}

export async function cancelMfaAction(): Promise<void> {
  await clearSession();
  redirect({ href: '/login', locale: (await getLocale()) as Locale });
}

export async function logoutAction(): Promise<void> {
  await api('/v1/auth/logout', { method: 'POST' });
  await clearSession();
  redirect({ href: '/login', locale: (await getLocale()) as Locale });
}
