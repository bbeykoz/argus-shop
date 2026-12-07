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
  Query,
} from '@nestjs/common';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { ListingPhotosService } from './listing-photos.service.js';
import { rejectSchema } from './listings.schemas.js';
import { ListingsService } from './listings.service.js';

const market = (value: string) => value.toUpperCase() as Market;
const flagged = (value: unknown) =>
  value === 'true' ? true : value === 'false' ? false : undefined;

/**
 * İnceleme kuyruğu (ADR-0012, ADR-0014): işaretli ilanlar önce. Moderatör ilanı işaretleri ve
 * geçmişiyle görür, kurala aykırı fotoğrafı kaldırır, onaylar veya hazır nedenle reddeder.
 */
@RequireStaff('MODERATOR')
@Controller('v1/admin/:market/listings')
export class ListingsModerationController {
  constructor(
    private readonly listings: ListingsService,
    private readonly photos: ListingPhotosService,
  ) {}

  @Get('review')
  queue(
    @Param('market') m: string,
    @Query('cursor') cursor: unknown,
    @Query('flagged') isFlagged: unknown,
  ) {
    return this.listings.reviewQueue(market(m), {
      cursor: typeof cursor === 'string' ? cursor : undefined,
      flagged: flagged(isFlagged),
    });
  }

  @Get(':id')
  view(@Param('market') m: string, @Param('id') id: string) {
    return this.listings.moderationView(market(m), id);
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
    await this.listings.reject(market(m), id, body, user, meta);
  }

  @Delete(':id/photos/:photoId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removePhoto(
    @Param('market') m: string,
    @Param('id') id: string,
    @Param('photoId') photoId: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.photos.removeByModerator(market(m), id, photoId, user, meta);
  }
}
