import { Module } from '@nestjs/common';
import {
  AdminCouponsController,
  CouponsController,
  MyStoreCouponsController,
} from './coupons.controller.js';
import { CouponsService } from './coupons.service.js';

/** Mağaza ve Argus kuponları (rakip 2, ADR-0119). Hak siparişle ayrılır, iptalde geri döner. */
@Module({
  controllers: [CouponsController, MyStoreCouponsController, AdminCouponsController],
  providers: [CouponsService],
  exports: [CouponsService],
})
export class CouponsModule {}
