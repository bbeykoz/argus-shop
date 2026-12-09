import { Module } from '@nestjs/common';
import { DigitalCodesController } from './digital-codes.controller.js';
import { DigitalCodesService } from './digital-codes.service.js';
import { DigitalCrypto } from './digital-crypto.service.js';

/** Dijital ürünler (Faz 6, ADR-0037): kod deposu; teslim akışları sonraki adımlarda. */
@Module({
  controllers: [DigitalCodesController],
  providers: [DigitalCodesService, DigitalCrypto],
  exports: [DigitalCodesService, DigitalCrypto],
})
export class DigitalModule {}
