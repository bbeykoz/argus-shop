import { Module } from '@nestjs/common';
import { HolidayController } from './holiday.controller.js';
import { HolidayService } from './holiday.service.js';

/** Satıcının tatil modu (ADR-0136); biten tatilleri bakım işi kapatır. */
@Module({
  controllers: [HolidayController],
  providers: [HolidayService],
  exports: [HolidayService],
})
export class HolidayModule {}
