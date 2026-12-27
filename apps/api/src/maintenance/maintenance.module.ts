import { Module } from '@nestjs/common';
import { DigitalCrypto } from '../digital/digital-crypto.service.js';
import { DigitalRekeyService } from '../digital/digital-rekey.service.js';
import { InvitesModule } from '../invites/invites.module.js';
import { MaintenanceQueue } from './maintenance.queue.js';
import { MaintenanceService } from './maintenance.service.js';

/** Arka plan temizlik işleri (teknik borç T2, ADR-0086) ve davet ödülleri (ADR-0120). */
@Module({
  imports: [InvitesModule],
  providers: [MaintenanceService, MaintenanceQueue, DigitalCrypto, DigitalRekeyService],
})
export class MaintenanceModule {}
