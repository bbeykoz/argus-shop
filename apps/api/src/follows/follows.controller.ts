import { Controller, Delete, Get, HttpCode, HttpStatus, Param, Put } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { SellerFollowsService } from './seller-follows.service.js';

/** Satıcı takibi (rakip farkı 5, ADR-0133): takip, bırakma ve durum; kimlikli, önbelleksiz. */
@Controller('v1/users/:id/follow')
export class SellerFollowController {
  constructor(private readonly follows: SellerFollowsService) {}

  @Get()
  status(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.follows.status(user, id);
  }

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  async follow(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.follows.follow(user, id);
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async unfollow(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.follows.unfollow(user, id);
  }
}

/** Takip ettiklerim: satıcılar ve hepsinin (mağazalar dahil) yeni ilanları. */
@Controller('v1/me')
export class MyFollowsController {
  constructor(private readonly follows: SellerFollowsService) {}

  @Get('followed-sellers')
  sellers(@CurrentUser() user: AuthUser) {
    return this.follows.mine(user);
  }

  @Get('followed-listings')
  listings(@CurrentUser() user: AuthUser, @Ctx() ctx: RequestContext) {
    return this.follows.feed(user, ctx.locale);
  }
}
