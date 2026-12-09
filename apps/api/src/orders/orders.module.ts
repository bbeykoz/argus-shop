import { Module } from '@nestjs/common';
import { OrderTransitions } from './order-transitions.service.js';

/** Sipariş çekirdeği (Faz 5a): durum makinesi ve defter. Uçlar Faz 5b–5c'de. */
@Module({
  providers: [OrderTransitions],
  exports: [OrderTransitions],
})
export class OrdersModule {}
