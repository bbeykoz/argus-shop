'use server';

import type { Locale } from '@argus/types';
import { redirect } from 'next/navigation';
import { getLocale, getTranslations } from 'next-intl/server';
import { getPathname } from '../../i18n/navigation';
import { raw, text, type FormState } from '@argus/bff';
import { api } from '../api';
import { failure, refreshPages, success } from '../form';
import { clearSession, currentUser } from '../session';

export async function revokeSessionAction(id: string): Promise<void> {
  await api(`/v1/auth/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' });
  refreshPages();
}

export async function logoutAllAction(): Promise<void> {
  await api('/v1/auth/logout-all', { method: 'POST' });
  await clearSession();
  redirect(getPathname({ href: '/login', locale: (await getLocale()) as Locale }));
}

export async function sendPasswordResetAction(): Promise<FormState> {
  const me = await currentUser();
  if (!me) return { status: 'error' };
  const result = await api('/v1/auth/password/forgot', {
    method: 'POST',
    auth: false,
    body: { email: me.email },
  });
  if (!result.ok) return failure(result.error);
  const t = await getTranslations('web.auth.forgot');
  return success(t('sent'));
}

export interface TotpSetup {
  readonly secret: string;
  readonly otpauthUri: string;
  readonly recoveryCodes?: readonly string[];
}

export async function totpSetupAction(): Promise<FormState<TotpSetup>> {
  const result = await api<TotpSetup>('/v1/me/2fa/totp/setup', { method: 'POST' });
  if (!result.ok) return failure(result.error);
  return success(undefined, { secret: result.data.secret, otpauthUri: result.data.otpauthUri });
}

export async function totpEnableAction(
  previous: FormState<TotpSetup>,
  form: FormData,
): Promise<FormState<TotpSetup>> {
  const result = await api<{ recoveryCodes: string[] }>('/v1/me/2fa/totp/enable', {
    method: 'POST',
    body: { code: text(form, 'code') ?? '' },
  });
  // Kurulum anahtarı hata sonrasında da ekranda kalır.
  if (!result.ok) return { ...(await failure<TotpSetup>(result.error)), data: previous.data };
  // Sayfa yeniden çizilmez: yedek kodlar bir kez, bu yanıtla gösterilir.
  return success(undefined, {
    secret: '',
    otpauthUri: '',
    recoveryCodes: result.data.recoveryCodes,
  });
}

export async function totpDisableAction(_: FormState, form: FormData): Promise<FormState> {
  const result = await api('/v1/me/2fa/totp/disable', {
    method: 'POST',
    body: { password: raw(form, 'password'), code: text(form, 'code') ?? '' },
  });
  if (!result.ok) return failure(result.error);
  refreshPages();
  const t = await getTranslations('web.security');
  return success(t('disabled'));
}

/** Yeni yedek kodlar (T3-2): eskiler geçersiz olur; kodlar yalnızca bu yanıtla gösterilir. */
export async function regenerateRecoveryCodesAction(
  _: FormState<{ readonly recoveryCodes: readonly string[] }>,
  form: FormData,
): Promise<FormState<{ readonly recoveryCodes: readonly string[] }>> {
  const result = await api<{ recoveryCodes: string[] }>('/v1/me/2fa/totp/recovery-codes', {
    method: 'POST',
    body: { password: raw(form, 'password'), code: text(form, 'code') ?? '' },
  });
  if (!result.ok) return failure(result.error);
  return success(undefined, { recoveryCodes: result.data.recoveryCodes });
}
