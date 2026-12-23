import { Module } from '@nestjs/common';
import { DigitalCrypto } from '../digital/digital-crypto.service.js';
import { DigitalRekeyService } from '../digital/digital-rekey.service.js';
import { MaintenanceQueue } from './maintenance.queue.js';
import { MaintenanceService } from './maintenance.service.js';

/** Arka plan temizlik işleri (teknik borç T2, ADR-0086). Yalnızca ortak altyapıya bağlıdır. */
@Module({
  providers: [MaintenanceService, MaintenanceQueue, DigitalCrypto, DigitalRekeyService],
})
export class MaintenanceModule {}
