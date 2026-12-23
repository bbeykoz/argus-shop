import { cookies } from 'next/headers';
import { sessionState, SessionUnavailableError, type SessionState } from '@argus/types';
import { cache } from 'react';
import { serverEnv } from '../env';
import { clearedSessionCookies, cookieNames, mfaCookie } from '../lib/session-cookies';
import type { Staff } from '../lib/staff';
import { api } from './api';

/** Oturum durumu (istek başına bir kez sorgulanır). */
const session = cache(async (): Promise<SessionState<Staff>> => {
  const jar = await cookies();
  const names = cookieNames(serverEnv().cookieSecure);
  if (!jar.get(names.access) && !jar.get(names.refresh)) return { kind: 'signed-out' };
  return sessionState(await api<Staff>('/v1/me'));
});

/** Oturum açık kullanıcı; oturum yoksa veya bilgi geçici olarak alınamadıysa `null`. */
export async function currentUser(): Promise<Staff | null> {
  const state = await session();
  return state.kind === 'user' ? state.user : null;
}

/**
 * Sayfa kapısı için: oturum yoksa `null`, bilgi geçici olarak alınamadıysa
 * `SessionUnavailableError` (hata sayfası; giriş sayfasına gönderilmez, T3-2).
 */
export async function signedInUser(): Promise<Staff | null> {
  const state = await session();
  if (state.kind === 'unavailable') throw new SessionUnavailableError(state.status);
  return state.kind === 'user' ? state.user : null;
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  for (const cookie of clearedSessionCookies(serverEnv().cookieSecure)) {
    jar.set(cookie.name, cookie.value, cookie.options);
  }
}

export async function setMfaChallenge(token: string, expiresIn: number): Promise<void> {
  const cookie = mfaCookie(token, expiresIn, serverEnv().cookieSecure);
  (await cookies()).set(cookie.name, cookie.value, cookie.options);
}

export async function mfaChallenge(): Promise<string | undefined> {
  return (await cookies()).get(cookieNames(serverEnv().cookieSecure).mfa)?.value;
}
