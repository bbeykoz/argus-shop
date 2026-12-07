import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import type { Market } from '@argus/types';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { rejectSchema } from './listings.schemas.js';
import { ListingsService } from './listings.service.js';

const market = (value: string) => value.toUpperCase() as Market;

/**
 * İnceleme kuyruğu (elle inceleme modunda). Otomatik moderasyon ve yönetim ekranı Faz 2d/2f'de;
 * bu uçlar onların temelidir.
 */
@RequireStaff('MODERATOR')
@Controller('v1/admin/:market/listings')
export class ListingsModerationController {
  constructor(private readonly listings: ListingsService) {}

  @Get('review')
  queue(@Param('market') m: string, @Query('cursor') cursor: unknown) {
    return this.listings.reviewQueue(market(m), typeof cursor === 'string' ? cursor : undefined);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.NO_CONTENT)
  async approve(
    @Param('market') m: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.listings.approve(market(m), id, user, meta);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.NO_CONTENT)
  async reject(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(rejectSchema)) body: z.output<typeof rejectSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.listings.reject(market(m), id, body.reason, user, meta);
  }
}
