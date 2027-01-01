import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { Restrictable } from '../penalties/account-standing.guard.js';
import { viewingPlanSchema, type ViewingPlanInput } from './viewings.schemas.js';
import { ViewingsService } from './viewings.service.js';

/** İlanın boş gezme saatleri (ADR-0149). */
@Controller('v1/listings/:id/viewings')
export class ListingViewingsController {
  constructor(private readonly viewings: ViewingsService) {}

  @Public()
  @Get()
  open(@Ctx() ctx: RequestContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.viewings.open(ctx.market, id);
  }
}

/** Kullanıcının randevuları ve kendi ilanlarının saatleri. */
@Controller('v1/me/viewings')
export class MyViewingsController {
  constructor(private readonly viewings: ViewingsService) {}

  @Get()
  mine(
    @CurrentUser() user: AuthUser,
    @Query('listing', new ParseUUIDPipe({ optional: true })) listing?: string,
  ) {
    return this.viewings.mine(user, listing);
  }

  @Get('listings/:id')
  plan(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.viewings.plan(user, id);
  }

  @Put('listings/:id')
  @Restrictable()
  @HttpCode(HttpStatus.NO_CONTENT)
  async savePlan(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodBodyPipe(viewingPlanSchema)) body: ViewingPlanInput,
  ) {
    await this.viewings.savePlan(user, ctx.locale, id, body);
  }

  @Post(':id')
  @Restrictable()
  @HttpCode(HttpStatus.NO_CONTENT)
  async book(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.viewings.book(user, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancel(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    await this.viewings.cancel(user, id);
  }
}
