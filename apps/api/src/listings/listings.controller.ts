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
  StreamableFile,
} from '@nestjs/common';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { AppException } from '../common/app.exception.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { searchText } from '../common/title-search.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import type { ListingStatus } from './listing-rules.js';
import { ListingPhotosService } from './listing-photos.service.js';
import {
  LISTING_STATUSES,
  listingCreateSchema,
  listingUpdateSchema,
  photoOrderSchema,
  photoRegisterSchema,
  photoUploadSchema,
} from './listings.schemas.js';
import { ListingsService } from './listings.service.js';
import { Restrictable } from '../penalties/account-standing.guard.js';
import { RequireCurrentTerms } from '../legal/current-terms.guard.js';
import { Delegable } from '../stores/store-delegation.js';
import { CachePublic } from '../common/cache-control.js';

const status = (value: unknown): ListingStatus | undefined =>
  (LISTING_STATUSES as readonly unknown[]).includes(value) ? (value as ListingStatus) : undefined;
const cursor = (value: unknown) => (typeof value === 'string' ? value : undefined);

/** Herkese açık ilan sayfası ve listeler (bulunulan marketin ilanları). */
@Public()
@CachePublic('listing')
@Controller('v1/listings')
export class PublicListingsController {
  constructor(private readonly listings: ListingsService) {}

  @Get(':id')
  view(@Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.listings.publicView(ctx.market, ctx.locale, id);
  }

  @Get(':id/similar')
  similar(@Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.listings.similar(ctx.market, ctx.locale, id);
  }

  /** Hikâye kartına konan fotoğraf (ADR-0150); kartı web sunucusu çizer. */
  @Get(':id/story-photo')
  async storyPhoto(@Ctx() ctx: RequestContext, @Param('id') id: string) {
    return new StreamableFile(await this.listings.storyPhoto(ctx.market, id), {
      type: 'image/jpeg',
    });
  }
}

/** Afişteki kısa bağlantı (ADR-0143): `/i/<numara>` ilanın adresini buradan öğrenir. */
@Public()
@Controller('v1/listing-numbers')
export class ListingNumbersController {
  constructor(private readonly listings: ListingsService) {}

  @Post(':number/scan')
  @HttpCode(HttpStatus.OK)
  scan(@Ctx() ctx: RequestContext, @Param('number') number: string) {
    if (!/^\d{1,9}$/.test(number)) {
      throw new AppException('listing.errors.notFound', HttpStatus.NOT_FOUND);
    }
    return this.listings.posterScan(ctx.market, Number(number));
  }
}

/** Satıcının yayındaki ilanları (genel profil sayfası). */
@Public()
@CachePublic('listing')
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

  @Delegable()
  @Get()
  mine(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Query('status') state: unknown,
    @Query('cursor') after: unknown,
    @Query('q') q?: unknown,
  ) {
    return this.listings.mine(user, ctx.locale, status(state), cursor(after), searchText(q));
  }

  @Delegable()
  @Get('counts')
  counts(@CurrentUser() user: AuthUser) {
    return this.listings.counts(user);
  }

  @Delegable('listing.created')
  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(listingCreateSchema)) body: z.output<typeof listingCreateSchema>,
  ) {
    return this.listings.create(user, ctx.locale, body);
  }

  @Delegable()
  @Get(':id')
  own(@CurrentUser() user: AuthUser, @Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.listings.ownView(user, ctx.locale, id);
  }

  @Delegable('listing.updated')
  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(listingUpdateSchema)) body: z.output<typeof listingUpdateSchema>,
  ) {
    return this.listings.update(user, id, body);
  }

  @Delegable('listing.deleted')
  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.listings.remove(user, id);
  }

  @Delegable('listing.published')
  @Restrictable()
  @RequireCurrentTerms()
  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @RequireKycLevel(1)
  publish(@CurrentUser() user: AuthUser, @Param('id') id: string, @Meta() meta: RequestMeta) {
    return this.listings.transition(user, id, 'publish', meta);
  }

  @Delegable('listing.renewed')
  @Restrictable()
  @RequireCurrentTerms()
  @Post(':id/renew')
  @HttpCode(HttpStatus.OK)
  @RequireKycLevel(1)
  renew(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.transition(user, id, 'renew');
  }

  @Delegable('listing.activated')
  @Restrictable()
  @RequireCurrentTerms()
  @Post(':id/activate')
  @HttpCode(HttpStatus.OK)
  @RequireKycLevel(1)
  activate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.transition(user, id, 'activate');
  }

  @Delegable('listing.deactivated')
  @Post(':id/deactivate')
  @HttpCode(HttpStatus.OK)
  deactivate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.transition(user, id, 'deactivate');
  }

  @Delegable('listing.sold')
  @Post(':id/sold')
  @HttpCode(HttpStatus.OK)
  sold(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.listings.transition(user, id, 'sold');
  }

  // --- Fotoğraflar (ADR-0013) ---------------------------------------------------------------

  @Delegable()
  @Post(':id/photos/upload-url')
  @HttpCode(HttpStatus.OK)
  photoUpload(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(photoUploadSchema)) body: z.output<typeof photoUploadSchema>,
  ) {
    return this.photos.createUpload(user, id, body.contentType, body.size);
  }

  @Delegable('listing.photo_added')
  @Post(':id/photos')
  @HttpCode(HttpStatus.ACCEPTED)
  photoRegister(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(photoRegisterSchema)) body: z.output<typeof photoRegisterSchema>,
  ) {
    return this.photos.register(user, id, body.key);
  }

  @Delegable('listing.photos_reordered')
  @Put(':id/photos/order')
  @HttpCode(HttpStatus.NO_CONTENT)
  async photoOrder(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(photoOrderSchema)) body: z.output<typeof photoOrderSchema>,
  ) {
    await this.photos.reorder(user, id, body.ids);
  }

  @Delegable('listing.photo_removed')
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
