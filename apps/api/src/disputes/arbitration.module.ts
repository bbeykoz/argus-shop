import { Module } from '@nestjs/common';
import { DigitalModule } from '../digital/digital.module.js';
import { MessagingModule } from '../messaging/messaging.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { ArbitrationController } from './arbitration.controller.js';
import { ArbitrationService } from './arbitration.service.js';

/** Hakem paneli (Faz 7c, ADR-0046). Kararın para tarafı `OrdersModule` içinde (zamanlayıcı). */
@Module({
  imports: [OrdersModule, PaymentsModule, MessagingModule, DigitalModule],
  controllers: [ArbitrationController],
  providers: [ArbitrationService],
})
export class ArbitrationModule {}
