import { Global, Module } from '@nestjs/common';
import { PresenceService } from './presence.service.js';
import { RealtimeTicketsService } from './realtime-tickets.service.js';
import { RealtimeController } from './realtime.controller.js';
import { RealtimePublisher } from './realtime.publisher.js';

/**
 * Gerçek zamanlı altyapı (Faz 4c, ADR-0026): bilet, yayıncı, çevrimiçi durumu. Global: oturum
 * iptali (auth) ve mesajlaşma aynı yayıncıyı kullanır. Socket.IO sunucusu mesajlaşmadadır.
 */
@Global()
@Module({
  controllers: [RealtimeController],
  providers: [RealtimePublisher, RealtimeTicketsService, PresenceService],
  exports: [RealtimePublisher, RealtimeTicketsService, PresenceService],
})
export class RealtimeModule {}
