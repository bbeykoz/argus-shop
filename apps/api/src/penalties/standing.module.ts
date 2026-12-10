import { Global, Module } from '@nestjs/common';
import { AccountStandingGuard } from './account-standing.guard.js';
import { StandingService } from './standing.service.js';

/**
 * Hesap durumu (Faz 7e, ADR-0048). Global: mesajlaşmanın otomatik kısıtlaması, sipariş
 * zamanlayıcısının taraması ve genel guard aynı servisi kullanır.
 */
@Global()
@Module({
  providers: [StandingService, AccountStandingGuard],
  exports: [StandingService, AccountStandingGuard],
})
export class StandingModule {}
