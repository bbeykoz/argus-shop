import { getMarketConfig, type MessageWarning } from '@argus/config';
import type { Market } from '@argus/types';
import { Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { ENV, type Env } from '../config/env.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { scanMessage } from './fraud-scanner.js';

const HOUR_MS = 3_600_000;

export interface StrikeResult {
  /** Bu iletiyle hesap kısıtlandıysa kısıtlamanın bitişi. */
  readonly restrictedUntil: Date | null;
}

/**
 * İleti dolandırıcılık bulguları ve tekrar eden ihlalde otomatik kısıtlama (Faz 4b, ADR-0025).
 * Eşikler gönderenin market ayarından okunur (`messaging.fraud`). İhlal kaydı ve kısıtlama
 * gönderenin kendi marketindedir; sohbet başka marketteyse de aynı sayaç işler.
 */
@Injectable()
export class MessagingFraudService {
  private readonly platformHosts: readonly string[];

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly audit: AuditService,
    @Inject(ENV) env: Env,
  ) {
    this.platformHosts = [...env.MARKET_HOSTS.keys()];
  }

  scan(text: string): MessageWarning[] {
    return scanMessage(text, { platformHosts: this.platformHosts });
  }

  /**
   * İhlal sayılan bulguları kaydeder. Pencere içinde `restrictAfter` farklı sohbette ihlal
   * eden etkin hesap `restrictHours` saat kısıtlanır (aynı sohbette tekrar tek sayılır).
   */
  async strike(
    auth: AuthUser,
    conversation: { readonly market: Market; readonly id: string },
    messageId: string,
    warnings: readonly MessageWarning[],
    now = new Date(),
  ): Promise<StrikeResult> {
    const rules = getMarketConfig(auth.market).messaging.fraud;
    const kinds = warnings.filter((w) => rules.strikeKinds.includes(w));
    if (kinds.length === 0) return { restrictedUntil: null };
    const db = this.databases.db(auth.market);
    await db.messagingStrike.create({
      data: {
        userId: auth.userId,
        conversationMarket: conversation.market,
        conversationId: conversation.id,
        messageId,
        kinds,
      },
    });
    const since = new Date(now.getTime() - rules.strikeWindowDays * 24 * HOUR_MS);
    const rows = await db.messagingStrike.findMany({
      where: { userId: auth.userId, createdAt: { gte: since } },
      select: { conversationMarket: true, conversationId: true },
    });
    const conversations = new Set(rows.map((r) => `${r.conversationMarket}:${r.conversationId}`));
    if (conversations.size < rules.restrictAfter) return { restrictedUntil: null };

    const until = new Date(now.getTime() + rules.restrictHours * HOUR_MS);
    const restricted = await db.$transaction(async (tx) => {
      // Yalnızca etkin hesap: personelin süresiz kısıtlaması veya askıya alma ezilmez.
      const { count } = await tx.user.updateMany({
        where: { id: auth.userId, status: 'ACTIVE' },
        data: { status: 'RESTRICTED', restrictedUntil: until },
      });
      if (count === 0) return false;
      await this.audit.record(tx, auth.market, {
        action: AUDIT_ACTIONS.messagingRestricted,
        actorId: auth.userId,
        targetId: auth.userId,
        metadata: {
          conversations: conversations.size,
          kinds,
          until: until.toISOString(),
        },
      });
      return true;
    });
    return { restrictedUntil: restricted ? until : null };
  }

  /**
   * Moderatör kararıyla kısıtlama (mesaj şikâyeti, Faz 4f): taraf kendi marketinde market
   * ayarındaki süre kadar mesaj ve teklif gönderemez. Etkin hesap veya süreli kısıtlama uzatılır;
   * personelin süresiz kısıtlaması ve askıya alma ezilmez. Kısıtlandıysa bitiş, değilse null.
   */
  async restrictByModerator(
    party: { readonly market: Market; readonly userId: string },
    actor: AuthUser,
    metadata: Record<string, string>,
    now = new Date(),
  ): Promise<Date | null> {
    const hours = getMarketConfig(party.market).messaging.fraud.restrictHours;
    const until = new Date(now.getTime() + hours * HOUR_MS);
    return this.databases.db(party.market).$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({
        where: {
          id: party.userId,
          OR: [
            { status: 'ACTIVE' },
            { status: 'RESTRICTED', restrictedUntil: { not: null, lt: until } },
          ],
        },
        data: { status: 'RESTRICTED', restrictedUntil: until },
      });
      if (count === 0) return null;
      await this.audit.record(tx, party.market, {
        action: AUDIT_ACTIONS.messagingRestricted,
        actorId: actor.userId,
        targetId: party.userId,
        metadata: { ...metadata, until: until.toISOString(), by: 'moderator' },
      });
      return until;
    });
  }

  /** Süresi dolan otomatik kısıtlamayı kaldırır; kaldırıldıysa true. */
  async liftExpired(auth: AuthUser, now = new Date()): Promise<boolean> {
    return this.databases.db(auth.market).$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({
        where: { id: auth.userId, status: 'RESTRICTED', restrictedUntil: { lte: now } },
        data: { status: 'ACTIVE', restrictedUntil: null },
      });
      if (count === 0) return false;
      await this.audit.record(tx, auth.market, {
        action: AUDIT_ACTIONS.messagingRestrictionLifted,
        targetId: auth.userId,
      });
      return true;
    });
  }
}
