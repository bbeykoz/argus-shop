import { normalizeInviteCode } from '@argus/config';
import { cache } from 'react';
import type { InvitePreview, MyInvites } from '../lib/invites';
import { api } from './api';

/** Davet okumaları (rakip 2, ADR-0120). */
export async function loadMyInvites(): Promise<MyInvites | null> {
  const result = await api<MyInvites>('/v1/me/invites');
  return result.ok ? result.data : null;
}

/** Davet bağlantısı; bozuk ya da tanınmayan kodda null. */
export const loadInvite = cache(async (raw: unknown): Promise<InvitePreview | null> => {
  const code = normalizeInviteCode(raw);
  if (!code) return null;
  const result = await api<InvitePreview>(`/v1/invites/${code}`, { auth: false });
  return result.ok ? result.data : null;
});
