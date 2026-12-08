import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../config/env.js';
import { RedisService } from '../infra/redis.service.js';
import { RealtimePublisher } from '../realtime/realtime.publisher.js';

const PREFIX = 'sess:revoked:';

/**
 * Erişim tokenları durumsuzdur (15 dk). Çıkış / tüm cihazlardan çıkış / şifre sıfırlama anında
 * etkili olsun diye iptal edilen oturum kimlikleri, erişim tokenının ömrü kadar Redis'te tutulur.
 *
 * Redis erişilemezse denetim atlanır (açık başarısızlık): yenileme tokenları veritabanında zaten
 * iptal edildiği için risk en fazla bir erişim tokenı ömrüyle sınırlıdır.
 */
@Injectable()
export class SessionRevocationService {
  private readonly logger = new Logger(SessionRevocationService.name);

  constructor(
    private readonly redis: RedisService,
    @Inject(ENV) private readonly env: Env,
    private readonly realtime: RealtimePublisher,
  ) {}

  async revoke(sessionIds: readonly string[]): Promise<void> {
    if (sessionIds.length === 0) return;
    // Gerçek zamanlı bağlantılar bilet anında doğrulanır; iptalde hemen kesilir (ADR-0026).
    this.realtime.disconnectSessions(sessionIds);
    try {
      const client = await this.redis.ready();
      const pipeline = client.pipeline();
      for (const id of sessionIds) {
        pipeline.set(`${PREFIX}${id}`, '1', 'EX', this.env.ACCESS_TOKEN_TTL_SECONDS);
      }
      await pipeline.exec();
    } catch (error) {
      this.logger.warn(`Oturum iptali Redis'e yazılamadı: ${String(error)}`);
    }
  }

  async isRevoked(sessionId: string): Promise<boolean> {
    try {
      return (await (await this.redis.ready()).exists(`${PREFIX}${sessionId}`)) === 1;
    } catch (error) {
      this.logger.warn(`Oturum iptali denetlenemedi: ${String(error)}`);
      return false;
    }
  }
}
