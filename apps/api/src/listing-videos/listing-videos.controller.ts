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
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Delegable } from '../stores/store-delegation.js';
import { rejectSchema } from '../listings/listings.schemas.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { VIDEO_CONTENT_TYPES } from './listing-video.js';
import { ListingVideosService } from './listing-videos.service.js';

const uploadSchema = z.strictObject({
  contentType: z.enum(VIDEO_CONTENT_TYPES),
  size: z.int().positive(),
});
const registerSchema = z.strictObject({ key: z.string().min(1).max(200) });
const marketOf = (value: string) => value.toUpperCase() as Market;
const pageOf = (value: unknown) => {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 && page < 1000 ? page : 0;
};

/** İlan videosu, satıcı tarafı (rakip 3b, ADR-0123). */
@Controller('v1/me/listings/:id/video')
export class MyListingVideoController {
  constructor(private readonly videos: ListingVideosService) {}

  @Delegable()
  @Get()
  view(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.videos.view(user, id);
  }

  @Delegable()
  @Post('upload-url')
  @HttpCode(HttpStatus.OK)
  upload(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(uploadSchema)) body: z.output<typeof uploadSchema>,
  ) {
    return this.videos.createUpload(user, id, body.contentType, body.size);
  }

  @Delegable('listing.video_added')
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  register(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(registerSchema)) body: z.output<typeof registerSchema>,
  ) {
    return this.videos.register(user, id, body.key);
  }

  @Delegable('listing.video_removed')
  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.videos.remove(user, id);
  }
}

/** Video onayı: ilandan ayrı kuyruk; ilan bu sırada yayında kalabilir. */
@RequireStaff('MODERATOR')
@Controller('v1/admin/:market/listing-videos')
export class ListingVideosModerationController {
  constructor(private readonly videos: ListingVideosService) {}

  @Get()
  queue(@Param('market') market: string, @Query('page') page: unknown) {
    return this.videos.reviewQueue(marketOf(market), pageOf(page));
  }

  @Post(':videoId/approve')
  @HttpCode(HttpStatus.NO_CONTENT)
  async approve(
    @Param('market') market: string,
    @Param('videoId') videoId: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.videos.approve(marketOf(market), videoId, user, meta);
  }

  @Post(':videoId/reject')
  @HttpCode(HttpStatus.NO_CONTENT)
  async reject(
    @Param('market') market: string,
    @Param('videoId') videoId: string,
    @Body(new ZodBodyPipe(rejectSchema)) body: z.output<typeof rejectSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.videos.reject(marketOf(market), videoId, body, user, meta);
  }
}
