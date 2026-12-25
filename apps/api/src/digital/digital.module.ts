import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { MessagingModule } from '../messaging/messaging.module.js';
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
import { MediationController } from './mediation.controller.js';
import { MediationService } from './mediation.service.js';
import { OrderChatService } from './order-chat.service.js';

/**
 * Dijital ürünler (Faz 6, ADR-0037/0038/0039): kod deposu, alıcıya kod gösterimi, elle
 * teslimin stoku ve teslim kanıtı, hesap devri (ADR-0040), aracılı devir ve sipariş sohbeti
 * (ADR-0041).
 */
@Module({
  imports: [CatalogModule, OrdersModule, PaymentsModule, MessagingModule],
  controllers: [
    DigitalCodesController,
    DigitalStockController,
    DigitalOrdersController,
    MediationController,
  ],
  providers: [
    DigitalCodesService,
    DigitalCrypto,
    DigitalDeliveryService,
    AccountTransferService,
    OrderChatService,
    MediationService,
  ],
  exports: [DigitalCodesService, DigitalCrypto, OrderChatService],
})
export class DigitalModule {}
