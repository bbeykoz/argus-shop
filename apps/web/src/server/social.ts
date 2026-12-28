import type { SocialProviderName } from '@argus/types';
import { cookies } from 'next/headers';
import { serverEnv } from '../env';
import {
  parseSocialState,
  parseSocialTicket,
  socialCookieNames,
  type SocialState,
  type SocialTicket,
} from '../lib/social-cookie';
import { api } from './api';

export async function socialState(): Promise<SocialState | undefined> {
  const names = socialCookieNames(serverEnv().cookieSecure);
  return parseSocialState((await cookies()).get(names.state)?.value);
}

export async function socialTicket(): Promise<SocialTicket | undefined> {
  const names = socialCookieNames(serverEnv().cookieSecure);
  return parseSocialTicket((await cookies()).get(names.ticket)?.value);
}

export interface SocialAccounts {
  readonly hasPassword: boolean;
  readonly providers: readonly SocialProviderName[];
  readonly items: readonly {
    readonly provider: SocialProviderName;
    readonly createdAt: string;
    readonly lastUsedAt: string;
  }[];
}

export async function loadSocialAccounts(): Promise<SocialAccounts | null> {
  const result = await api<SocialAccounts>('/v1/me/social-accounts');
  return result.ok ? result.data : null;
}
