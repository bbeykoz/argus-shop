import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import {
  DigitalCodesController,
  DigitalOrdersController,
  DigitalStockController,
} from './digital-codes.controller.js';
import { AccountTransferService } from './account-transfer.service.js';
import { DigitalCodesService } from './digital-codes.service.js';
import { DigitalCrypto } from './digital-crypto.service.js';
import { DigitalDeliveryService } from './digital-delivery.service.js';

/**
 * Dijital ürünler (Faz 6, ADR-0037/0038/0039): kod deposu, alıcıya kod gösterimi, elle
 * teslimin stoku ve teslim kanıtı, hesap devri (ADR-0040).
 */
@Module({
  imports: [OrdersModule, PaymentsModule],
  controllers: [DigitalCodesController, DigitalStockController, DigitalOrdersController],
  providers: [DigitalCodesService, DigitalCrypto, DigitalDeliveryService, AccountTransferService],
  exports: [DigitalCodesService, DigitalCrypto],
})
export class DigitalModule {}
