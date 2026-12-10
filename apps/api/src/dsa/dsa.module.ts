import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ListingsModule } from '../listings/listings.module.js';
import { DsaModerationController, DsaNoticesController } from './dsa.controller.js';
import { DsaService } from './dsa.service.js';

/** Giriş yapmadan yasa dışı içerik bildirimi (DSA md. 16, Faz 7e, ADR-0048). */
@Module({
  imports: [AuthModule, ListingsModule],
  controllers: [DsaNoticesController, DsaModerationController],
  providers: [DsaService],
})
export class DsaModule {}
