import type { Market } from '@argus/types';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { chatSchema } from './digital-codes.controller.js';
import { MediationService } from './mediation.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const rejectSchema = z.strictObject({ reason: z.string().trim().min(10).max(1000) });

/**
 * Aracılı hesap devri kuyruğu (Faz 6e, ADR-0041): destek görevlisi (SUPPORT), yalnızca yetkili
 * olduğu market. Yazan işlemler (ileti, bilgi görüntüleme, doğrulama, ret) siparişi üstlenen
 * görevliye açıktır.
 */
@RequireStaff('SUPPORT')
@Controller('v1/admin/:market/mediation')
export class MediationController {
  constructor(private readonly mediation: MediationService) {}

  @Get()
  queue(
    @Param('market') market: string,
    @Query('view') view: unknown,
    @CurrentUser() user: AuthUser,
  ) {
    return this.mediation.queue(marketOf(market), user, view === 'mine' ? 'mine' : 'open');
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  detail(@Param('market') market: string, @Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.mediation.detail(marketOf(market), id, user);
  }

  @Get(':id/messages')
  @Header('Cache-Control', 'no-store')
  messages(
    @Param('market') market: string,
    @Param('id') id: string,
    @Query('before') before: unknown,
    @CurrentUser() user: AuthUser,
  ) {
    return this.mediation.messages(
      marketOf(market),
      id,
      user,
      typeof before === 'string' ? before : undefined,
    );
  }

  @Post(':id/messages')
  @HttpCode(HttpStatus.CREATED)
  send(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(chatSchema)) body: z.output<typeof chatSchema>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.mediation.send(marketOf(market), id, user, body.text);
  }

  @Post(':id/claim')
  @HttpCode(HttpStatus.OK)
  claim(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.mediation.claim(marketOf(market), id, user, meta);
  }

  @Post(':id/release')
  @HttpCode(HttpStatus.OK)
  release(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.mediation.release(marketOf(market), id, user, meta);
  }

  @Get(':id/account')
  @Header('Cache-Control', 'no-store')
  account(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.mediation.account(marketOf(market), id, user, meta);
  }

  @Post(':id/verify')
  @HttpCode(HttpStatus.OK)
  verify(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.mediation.verify(marketOf(market), id, user, meta);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  reject(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(rejectSchema)) body: z.output<typeof rejectSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.mediation.reject(marketOf(market), id, user, body.reason, meta);
  }
}
