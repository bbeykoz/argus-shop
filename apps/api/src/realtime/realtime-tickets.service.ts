import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { RedisService } from '../infra/redis.service.js';

/** Biletin ömrü (saniye): BFF alır, tarayıcı hemen bağlanır. */
export const TICKET_TTL_SECONDS = 60;
const PREFIX = 'rt:ticket:';
const TICKET = /^[\w-]{43}$/;

const keyOf = (ticket: string) => PREFIX + createHash('sha256').update(ticket).digest('hex');

/**
 * Gerçek zamanlı bağlantı bileti (ADR-0026). Erişim tokenı tarayıcıya hiç gitmez: web sunucusu
 * (BFF) oturum adına bilet alır, tarayıcı bileti bir kez bağlanmak için kullanır. Redis'te
 * yalnızca biletin özeti tutulur; `GETDEL` ile tek kullanımlıktır.
 */
@Injectable()
export class RealtimeTicketsService {
  constructor(private readonly redis: RedisService) {}

  async issue(auth: AuthUser): Promise<{ ticket: string; expiresIn: number }> {
    const ticket = randomBytes(32).toString('base64url');
    const value: AuthUser = {
      userId: auth.userId,
      publicId: auth.publicId,
      market: auth.market,
      sessionId: auth.sessionId,
      ...(auth.actorId ? { actorId: auth.actorId } : {}),
    };
    await (
      await this.redis.ready()
    ).set(keyOf(ticket), JSON.stringify(value), 'EX', TICKET_TTL_SECONDS);
    return { ticket, expiresIn: TICKET_TTL_SECONDS };
  }

  /** Bileti tüketir; geçersiz, süresi dolmuş veya kullanılmışsa null. */
  async redeem(ticket: unknown): Promise<AuthUser | null> {
    if (typeof ticket !== 'string' || !TICKET.test(ticket)) return null;
    const raw = await (await this.redis.ready()).getdel(keyOf(ticket));
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  }
}
