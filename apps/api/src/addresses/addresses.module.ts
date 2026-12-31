import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module.js';
import { PlacesModule } from '../places/places.module.js';
import { AddressesController } from './addresses.controller.js';
import { AddressesService } from './addresses.service.js';

/** Adres defteri (göze çarpanlar 3, ADR-0126). */
@Module({
  imports: [OrdersModule, PlacesModule],
  controllers: [AddressesController],
  providers: [AddressesService],
})
export class AddressesModule {}
