import { getMarketConfig, normalizeInviteCode } from '@argus/config';
import type { Market } from '@argus/types';
import type { Prisma } from '../generated/prisma/client.js';

/**
 * Yeni üyeyi davet edene bağlar (kayıt işleminin içinde). Tanınmayan kod sessizce geçilir: kayıt
 * yanıtı hiçbir hesap hakkında bilgi vermez (ADR-0005).
 */
export async function recordInvite(
  tx: Pick<Prisma.TransactionClient, 'user' | 'invite'>,
  market: Market,
  inviteeId: string,
  rawCode: string | undefined,
): Promise<void> {
  const code = normalizeInviteCode(rawCode);
  if (!code || !getMarketConfig(market).invites.enabled) return;
  const inviter = await tx.user.findUnique({
    where: { inviteCode: code },
    select: { id: true, status: true },
  });
  if (inviter?.status !== 'ACTIVE') return;
  await tx.invite.create({ data: { inviteeId, inviterId: inviter.id } });
}
