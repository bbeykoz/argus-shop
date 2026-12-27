import { cookies } from 'next/headers';
import { sessionState, SessionUnavailableError, type SessionState } from '@argus/types';
import { cache } from 'react';
import { serverEnv } from '../env';
import { actAsCookie } from '../lib/act-as-cookie';
import { clearedSessionCookies, cookieNames, mfaCookie } from '../lib/session-cookies';
import { api } from './api';
import type { LegalDocumentType } from '@argus/types';

export interface Me {
  readonly id: string;
  readonly market: 'TR' | 'BG';
  readonly locale: 'tr' | 'bg' | 'en';
  readonly email: string;
  readonly emailVerified: boolean;
  readonly phone: string | null;
  readonly phoneVerified: boolean;
  readonly twoFactorEnabled: boolean;
  /** Google / Apple ile açılan hesabın şifresi olmayabilir (ADR-0121). */
  readonly hasPassword: boolean;
  readonly type: 'INDIVIDUAL' | 'BUSINESS';
  readonly kycLevel: number;
  readonly status: string;
  /** Kısıtlama veya askının bitişi; süresizse ya da yaptırım yoksa null (Faz 7h). */
  readonly statusUntil: string | null;
  readonly deletionScheduledFor: string | null;
  /** Yeniden onay bekleyen yasal metinler (Faz 9a, ADR-0066). */
  readonly pendingConsents?: readonly LegalDocumentType[];
  readonly displayName: string | null;
  readonly bio: string | null;
  readonly avatarUrl: string | null;
  /** Çevrimiçi durumu başkalarına görünür mü (Faz 6h). */
  readonly showOnlineStatus: boolean;
  readonly badges: readonly string[];
  readonly trustScore: number;
  readonly createdAt: string;
}

/** Oturum durumu (istek başına bir kez sorgulanır). */
const session = cache(async (): Promise<SessionState<Me>> => {
  const jar = await cookies();
  const names = cookieNames(serverEnv().cookieSecure);
  if (!jar.get(names.access) && !jar.get(names.refresh)) return { kind: 'signed-out' };
  return sessionState(await api<Me>('/v1/me'));
});

/**
 * Oturum açık kullanıcı; oturum yoksa veya bilgi geçici olarak alınamadıysa `null`. Başlık,
 * bantlar ve herkese açık sayfalar içindir: API'nin geçici hatası sayfayı düşürmez.
 */
export async function currentUser(): Promise<Me | null> {
  const state = await session();
  return state.kind === 'user' ? state.user : null;
}

/**
 * Giriş gerektiren sayfalar için: oturum yoksa `null`, bilgi geçici olarak alınamadıysa
 * `SessionUnavailableError` (hata sayfası "tekrar dene" gösterir, giriş sayfasına gönderilmez).
 */
export async function signedInUser(): Promise<Me | null> {
  const state = await session();
  if (state.kind === 'unavailable') throw new SessionUnavailableError(state.status);
  return state.kind === 'user' ? state.user : null;
}

export async function clearSession(): Promise<void> {
  const jar = await cookies();
  for (const cookie of clearedSessionCookies(serverEnv().cookieSecure)) {
    jar.set(cookie.name, cookie.value, cookie.options);
  }
  // Mağaza adına çalışma seçimi oturumla biter (ADR-0058).
  const actAs = actAsCookie(serverEnv().cookieSecure, null);
  jar.set(actAs.name, actAs.value, actAs.options);
}

export async function setMfaChallenge(token: string, expiresIn: number): Promise<void> {
  const cookie = mfaCookie(token, expiresIn, serverEnv().cookieSecure);
  (await cookies()).set(cookie.name, cookie.value, cookie.options);
}

export async function mfaChallenge(): Promise<string | undefined> {
  return (await cookies()).get(cookieNames(serverEnv().cookieSecure).mfa)?.value;
}

export async function refreshCookie(): Promise<string | undefined> {
  return (await cookies()).get(cookieNames(serverEnv().cookieSecure).refresh)?.value;
}
