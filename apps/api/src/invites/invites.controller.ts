import { Controller, Get, Param } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { InvitesService } from './invites.service.js';

/** Arkadaşını davet et (rakip 2, ADR-0120). */
@Controller('v1')
export class InvitesController {
  constructor(private readonly invites: InvitesService) {}

  @Get('me/invites')
  mine(@CurrentUser() user: AuthUser) {
    return this.invites.mine(user);
  }

  @Public()
  @Get('invites/:code')
  preview(@Ctx() ctx: RequestContext, @Param('code') code: string) {
    return this.invites.preview(ctx.market, code);
  }
}
