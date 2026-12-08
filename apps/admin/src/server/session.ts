import { cookies } from 'next/headers';
import { cache } from 'react';
import { serverEnv } from '../env';
import { clearedSessionCookies, cookieNames, mfaCookie } from '../lib/session-cookies';
import type { Staff } from '../lib/staff';
import { api } from './api';

/** Oturum açık kullanıcı (istek başına bir kez sorgulanır); oturum yoksa `null`. */
export const currentUser = cache(async (): Promise<Staff | null> => {
  const jar = await cookies();
  const names = cookieNames(serverEnv().cookieSecure);
  if (!jar.get(names.access) && !jar.get(names.refresh)) return null;
  const result = await api<Staff>('/v1/me');
  return result.ok ? result.data : null;
});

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
