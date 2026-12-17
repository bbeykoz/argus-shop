import { Module } from '@nestjs/common';
import {
  MarketSettingsAdminController,
  MarketSettingsController,
} from './market-settings.controller.js';
import { MarketSettingsService } from './market-settings.service.js';

/**
 * Panelden düzenlenen market ayarları (Faz 8l, ADR-0064). Kayıt açılışta yüklenir;
 * `getMarketConfig` çağıranları değişiklikten haberdar olmadan yeni değeri okur.
 */
@Module({
  controllers: [MarketSettingsController, MarketSettingsAdminController],
  providers: [MarketSettingsService],
  exports: [MarketSettingsService],
})
export class MarketSettingsModule {}
