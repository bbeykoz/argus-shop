import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import type { ListingStatus } from './listing-rules.js';
import { ListingPhotosService } from './listing-photos.service.js';
import {
  LISTING_STATUSES,
  browseQuerySchema,
  listingCreateSchema,
  listingUpdateSchema,
  photoOrderSchema,
  photoRegisterSchema,
  photoUploadSchema,
} from './listings.schemas.js';
import { ListingsService } from './listings.service.js';

const status = (value: unknown): ListingStatus | undefined =>
  (LISTING_STATUSES as readonly unknown[]).includes(value) ? (value as ListingStatus) : undefined;
const cursor = (value: unknown) => (typeof value === 'string' ? value : undefined);

/** Herkese açık ilan sayfası ve listeler (bulunulan marketin ilanları). */
@Public()
@Controller('v1/listings')
export class PublicListingsController {
  constructor(private readonly listings: ListingsService) {}

  @Get()
  browse(
    @Ctx() ctx: RequestContext,
    @Query(new ZodBodyPipe(browseQuerySchema)) query: z.output<typeof browseQuerySchema>,
  ) {
    return this.listings.browse(ctx.market, ctx.locale, query);
  }

  @Get(':id')
  view(@Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.listings.publicView(ctx.market, ctx.locale, id);
  }

  @Get(':id/similar')
  similar(@Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.listings.similar(ctx.market, ctx.locale, id);
  }
}

/** Satıcının yayındaki ilanları (genel profil sayfası). */
@Public()
@Controller('v1/users/:id/listings')
export class SellerListingsController {
  constructor(private readonly listings: ListingsService) {}

  @Get()
  list(@Ctx() ctx: RequestContext, @Param('id') id: string, @Query('cursor') after: unknown) {
    return this.listings.bySeller(ctx.locale, id, cursor(after));
  }
}

/**
 * Kullanıcının ilanları. Taslak için giriş yeter; yayınlama ve yenileme doğrulanmış telefon
 * (KYC 1) ister (proje sahibinin kararı, 07.12.2026).
 */
@Controller('v1/me/listings')
export class MyListingsController {
  constructor(
    private readonly listings: ListingsService,
    private readonly photos: ListingPhotosService,
  ) {}

  @Get()
  mine(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Query('status') state: unknown,
    @Query('cursor') after: unknown,
  ) {
    return this.listings.mine(user, ctx.locale, status(state), cursor(after));
  }

  @Get('counts')
  counts(@CurrentUser() user: AuthUser) {
    return this.listings.counts(user);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(listingCreateSchema)) body: z.output<typeof listingCreateSchema>,
  ) {
    return this.listings.create(user, ctx.locale, body);
  }

  @Get(':id')
  own(@CurrentUser() user: AuthUser, @Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.listings.ownView(user, ctx.locale, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(listingUpdateSchema)) body: z.output<typeof listingUpdateSchema>,
  ) {
    return this.listings.update(user, id, body);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.listings.remove(user, id);
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @RequireKycLevel(1)
  publish(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.transition(user, id, 'publish');
  }

  @Post(':id/renew')
  @HttpCode(HttpStatus.OK)
  @RequireKycLevel(1)
  renew(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.transition(user, id, 'renew');
  }

  @Post(':id/activate')
  @HttpCode(HttpStatus.OK)
  @RequireKycLevel(1)
  activate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.transition(user, id, 'activate');
  }

  @Post(':id/deactivate')
  @HttpCode(HttpStatus.OK)
  deactivate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.transition(user, id, 'deactivate');
  }

  @Post(':id/sold')
  @HttpCode(HttpStatus.OK)
  sold(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.transition(user, id, 'sold');
  }

  // --- Fotoğraflar (ADR-0013) ---------------------------------------------------------------

  @Post(':id/photos/upload-url')
  @HttpCode(HttpStatus.OK)
  photoUpload(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(photoUploadSchema)) body: z.output<typeof photoUploadSchema>,
  ) {
    return this.photos.createUpload(user, id, body.contentType, body.size);
  }

  @Post(':id/photos')
  @HttpCode(HttpStatus.ACCEPTED)
  photoRegister(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(photoRegisterSchema)) body: z.output<typeof photoRegisterSchema>,
  ) {
    return this.photos.register(user, id, body.key);
  }

  @Put(':id/photos/order')
  @HttpCode(HttpStatus.NO_CONTENT)
  async photoOrder(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(photoOrderSchema)) body: z.output<typeof photoOrderSchema>,
  ) {
    await this.photos.reorder(user, id, body.ids);
  }

  @Delete(':id/photos/:photoId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async photoRemove(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('photoId') photoId: string,
  ) {
    await this.photos.remove(user, id, photoId);
  }
}
