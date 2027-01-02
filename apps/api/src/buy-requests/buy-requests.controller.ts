import type { Market } from '@argus/types';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { Restrictable } from '../penalties/account-standing.guard.js';
import { reviewReportSchema, type ReviewReportInput } from '../reviews/reviews.schemas.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { BuyRequestModerationService } from './buy-request-moderation.service.js';
import {
  buyRequestDecisionSchema,
  buyRequestSchema,
  type BuyRequestInput,
} from './buy-requests.schemas.js';
import { BuyRequestsService } from './buy-requests.service.js';

const textOf = (value: unknown) =>
  typeof value === 'string' && value.length > 0 && value.length <= 64 ? value : undefined;
const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};
const marketOf = (value: string) => value.toUpperCase() as Market;

/** Alım ilanları (rakip farkı 6, ADR-0134): liste, ayrıntı, yeni ilan ve satıcının önerisi. */
@Controller('v1/buy-requests')
export class BuyRequestsController {
  constructor(
    private readonly requests: BuyRequestsService,
    private readonly moderation: BuyRequestModerationService,
  ) {}

  @Public()
  @Get()
  list(
    @Ctx() ctx: RequestContext,
    @Query('category') category: unknown,
    @Query('page') page: unknown,
  ) {
    return this.requests.list(ctx.market, ctx.locale, textOf(category), pageOf(page));
  }

  @Public()
  @Get(':id')
  one(@Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.requests.one(ctx.market, ctx.locale, id);
  }

  @Restrictable()
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(buyRequestSchema)) body: BuyRequestInput,
  ) {
    return this.requests.create(user, ctx.locale, body);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.NO_CONTENT)
  async close(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.requests.close(user, id);
  }

  @Restrictable()
  @Post(':id/renew')
  @HttpCode(HttpStatus.NO_CONTENT)
  async renew(@CurrentUser() user: AuthUser, @Ctx() ctx: RequestContext, @Param('id') id: string) {
    await this.requests.renew(user, ctx.locale, id);
  }

  @Restrictable()
  @Put(':id/offers/:listingId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async offer(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('listingId') listingId: string,
  ) {
    await this.requests.offer(user, id, listingId);
  }

  @Delete(':id/offers/:listingId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async withdraw(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('listingId') listingId: string,
  ) {
    await this.requests.withdraw(user, id, listingId);
  }

  @Post(':id/report')
  @HttpCode(HttpStatus.NO_CONTENT)
  async report(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(reviewReportSchema)) body: ReviewReportInput,
  ) {
    await this.moderation.report(user, id, body);
  }
}

/** Kullanıcının kendi alım ilanları ve bir alım ilanında yapabilecekleri. */
@Controller('v1/me/buy-requests')
export class MyBuyRequestsController {
  constructor(private readonly requests: BuyRequestsService) {}

  @Get()
  mine(@CurrentUser() user: AuthUser, @Ctx() ctx: RequestContext) {
    return this.requests.mine(user, ctx.locale);
  }

  @Get(':id')
  view(@CurrentUser() user: AuthUser, @Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.requests.viewer(user, ctx.locale, id);
  }
}

/** Şikâyet edilen alım ilanları (yalnızca yetkili olunan market). */
@RequireStaff('MODERATOR')
@Controller('v1/admin/:market/buy-requests')
export class BuyRequestModerationController {
  constructor(private readonly moderation: BuyRequestModerationService) {}

  @Get()
  queue(@Param('market') market: string, @Query('page') page: unknown) {
    return this.moderation.queue(marketOf(market), pageOf(page));
  }

  @Post(':id/decide')
  @HttpCode(HttpStatus.OK)
  decide(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(buyRequestDecisionSchema))
    body: z.output<typeof buyRequestDecisionSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.moderation.decide(marketOf(market), id, body.decision, body.note, user, meta);
  }
}
