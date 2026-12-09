import { Module } from '@nestjs/common';
import { DigitalCodesController, OrderCodesController } from './digital-codes.controller.js';
import { DigitalCodesService } from './digital-codes.service.js';
import { DigitalCrypto } from './digital-crypto.service.js';

/** Dijital ürünler (Faz 6, ADR-0037/0038): kod deposu ve alıcıya kod gösterimi. */
@Module({
  controllers: [DigitalCodesController, OrderCodesController],
  providers: [DigitalCodesService, DigitalCrypto],
  exports: [DigitalCodesService, DigitalCrypto],
})
export class DigitalModule {}
