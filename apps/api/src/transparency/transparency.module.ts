import { Module } from '@nestjs/common';
import { TransparencyController } from './transparency.controller.js';
import { TransparencyService } from './transparency.service.js';

/** DSA şeffaflık raporu (md. 15 ve 24, Faz 8m, ADR-0065). */
@Module({
  controllers: [TransparencyController],
  providers: [TransparencyService],
})
export class TransparencyModule {}
