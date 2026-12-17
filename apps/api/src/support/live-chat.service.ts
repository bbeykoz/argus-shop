import { getMarketConfig } from '@argus/config';
import { encodeId } from '@argus/types';
import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { LiveChatProvider, type LiveChatWidget } from './live-chat.provider.js';
import { withinHours } from './support-rules.js';

export type LiveChatUnavailable = 'disabled' | 'outsideHours';

/**
 * Canlı destek penceresinin durumu (Faz 8j, ADR-0062): yalnızca giriş yapmış kullanıcıya ve
 * market çalışma saatlerinde. Saat dışında web destek talebine yönlendirir.
 */
@Injectable()
export class LiveChatService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly provider: LiveChatProvider,
  ) {}

  async status(auth: AuthUser, now = new Date()) {
    const market = getMarketConfig(auth.market);
    const hours = market.support.liveChat;
    const schedule = {
      days: hours.days,
      from: hours.from,
      to: hours.to,
      timeZone: market.timeZone,
    };
    const unavailable = (reason: LiveChatUnavailable) => ({
      available: false as const,
      reason,
      hours: schedule,
      widget: null,
    });
    if (!market.support.enabled || !hours.enabled) return unavailable('disabled');
    if (!withinHours(now, market.timeZone, hours)) return unavailable('outsideHours');
    const user = await this.databases.db(auth.market).user.findUnique({
      where: { id: auth.userId },
      select: { locale: true, profile: { select: { displayName: true } } },
    });
    const widget: LiveChatWidget | null = user
      ? this.provider.widget({
          userId: encodeId(auth.market, auth.userId),
          name: user.profile?.displayName ?? null,
          locale: user.locale,
        })
      : null;
    if (!widget) return unavailable('disabled');
    return { available: true as const, reason: null, hours: schedule, widget };
  }
}
