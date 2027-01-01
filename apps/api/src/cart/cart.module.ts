import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { CouponsModule } from '../coupons/coupons.module.js';
import { MultiBuyModule } from '../multi-buy/multi-buy.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { StoresModule } from '../stores/stores.module.js';
import { CartController, CheckoutsController } from './cart.controller.js';
import { CartService } from './cart.service.js';

/** Mağaza ürünleri sepeti ve tek ödeme (giydirme d2, ADR-0100). */
@Module({
  imports: [OrdersModule, StoresModule, CatalogModule, CouponsModule, MultiBuyModule],
  controllers: [CartController, CheckoutsController],
  providers: [CartService],
})
export class CartModule {}
