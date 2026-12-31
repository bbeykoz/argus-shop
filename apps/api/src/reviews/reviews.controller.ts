import type { Market } from '@argus/types';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { AllowSuspended, Restrictable } from '../penalties/account-standing.guard.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { ReviewsService } from './reviews.service.js';
import {
  reviewDecisionSchema,
  reviewPhotoUploadSchema,
  reviewReplySchema,
  reviewReportSchema,
  reviewSchema,
  type ReviewInput,
  type ReviewReportInput,
} from './reviews.schemas.js';
import { CachePublic } from '../common/cache-control.js';

const text = (value: unknown) =>
  typeof value === 'string' && value.length <= 64 ? value : undefined;
const ratingOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : NaN;
  return Number.isInteger(number) && number >= 1 && number <= 5 ? number : undefined;
};
const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};

/**
 * Sipariş sayfasındaki yorum (Faz 8i, ADR-0061). Kartı askıdaki hesap da görür; yazma ve
 * düzenleme askıda ve kısıtlı hesapta kapalı (herkese açık içerik).
 */
@AllowSuspended()
@Controller('v1/orders/:id/review')
export class OrderReviewController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  get(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.reviews.forOrder(user, id);
  }

  @AllowSuspended(false)
  @Restrictable()
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(reviewSchema)) body: ReviewInput,
  ) {
    return this.reviews.create(user, ctx.locale, id, body);
  }

  /** Yorum fotoğrafı için imzalı yükleme adresi (ADR-0137). */
  @AllowSuspended(false)
  @Restrictable()
  @Post('photos/uploads')
  createUpload(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(reviewPhotoUploadSchema)) body: z.output<typeof reviewPhotoUploadSchema>,
  ) {
    return this.reviews.photoUpload(user, id, body.contentType, body.size);
  }

  @AllowSuspended(false)
  @Restrictable()
  @Patch()
  edit(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(reviewSchema)) body: ReviewInput,
  ) {
    return this.reviews.edit(user, ctx.locale, id, body);
  }
}

/** Satıcı yanıtı ve şikâyet. */
@Controller('v1/reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Restrictable()
  @Post(':id/reply')
  @HttpCode(HttpStatus.OK)
  reply(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(reviewReplySchema)) body: z.output<typeof reviewReplySchema>,
  ) {
    return this.reviews.reply(user, id, body.text);
  }

  @Post(':id/report')
  @HttpCode(HttpStatus.NO_CONTENT)
  async report(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(reviewReportSchema)) body: ReviewReportInput,
  ) {
    await this.reviews.report(user, id, body);
  }
}

/** Satıcının herkese açık yorumları (profil ve mağaza sayfası). */
@Controller('v1/users/:id/reviews')
export class SellerReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Public()
  @CachePublic('listing')
  @Get()
  list(@Param('id') id: string, @Query() query: Record<string, unknown>) {
    return this.reviews.listForSeller(id, text(query.cursor), {
      rating: ratingOf(query.rating),
      photos: query.photos === 'true',
      listing: text(query.listing),
    });
  }
}

const marketOf = (value: string) => value.toUpperCase() as Market;

/** Yorum moderasyonu: onay bekleyenler ve şikâyetler (yalnızca yetkili olunan market). */
@RequireStaff('MODERATOR')
@Controller('v1/admin/:market/reviews')
export class ReviewModerationController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get()
  queue(@Param('market') market: string, @Query('page') page: unknown) {
    return this.reviews.queue(marketOf(market), pageOf(page));
  }

  @Post(':id/decide')
  @HttpCode(HttpStatus.OK)
  decide(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(reviewDecisionSchema)) body: z.output<typeof reviewDecisionSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.reviews.decide(marketOf(market), id, body.decision, body.note, user, meta);
  }
}
