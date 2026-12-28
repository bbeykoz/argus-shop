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
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { FavoriteOffersQueue } from './favorite-offers.queue.js';
import { FavoriteOffersService } from './favorite-offers.service.js';
import { favoriteIdsSchema, favoriteOfferSchema } from './favorites.schemas.js';

/** Satıcı: ilanı favorileyenlere süreli özel fiyat (ADR-0130). */
@Controller('v1/me/listings/:listingId/favorite-offer')
export class ListingFavoriteOfferController {
  constructor(
    private readonly offers: FavoriteOffersService,
    private readonly queue: FavoriteOffersQueue,
  ) {}

  @Get()
  options(@CurrentUser() user: AuthUser, @Param('listingId') listingId: string) {
    return this.offers.options(user, listingId);
  }

  @Post()
  async create(
    @CurrentUser() user: AuthUser,
    @Param('listingId') listingId: string,
    @Body(new ZodBodyPipe(favoriteOfferSchema)) body: z.output<typeof favoriteOfferSchema>,
  ) {
    const offer = await this.offers.create(user, listingId, body.amountMinor);
    await this.queue.enqueue(user.market, offer.id);
    return offer;
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  async cancel(@CurrentUser() user: AuthUser, @Param('listingId') listingId: string) {
    await this.offers.cancel(user, listingId);
  }
}

/** Alıcı: favorilerindeki ilanlarda kendisine özel fiyatlar. */
@Controller('v1/me/favorite-offers')
export class FavoriteOffersController {
  constructor(private readonly offers: FavoriteOffersService) {}

  @Get()
  async live(
    @CurrentUser() user: AuthUser,
    @Query(new ZodBodyPipe(favoriteIdsSchema)) query: z.output<typeof favoriteIdsSchema>,
  ) {
    return { items: [...(await this.offers.live(user, query.ids)).values()] };
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  accept(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.offers.accept(user, id);
  }
}
