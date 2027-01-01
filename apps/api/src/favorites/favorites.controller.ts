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
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import {
  favoriteAddSchema,
  favoriteIdsSchema,
  favoriteListSchema,
  favoriteUpdateSchema,
  favoriteViewSchema,
} from './favorites.schemas.js';
import { FavoritesService } from './favorites.service.js';

const text = (value: unknown) => (typeof value === 'string' ? value : undefined);
const notifySchema = z.strictObject({ notify: z.boolean() });

/** Favoriler (giriş gerekir). Kalp düğmesi: PUT ekler, DELETE çıkarır; ikisi de idempotent. */
@Controller('v1/me/favorites')
export class FavoritesController {
  constructor(private readonly favorites: FavoritesService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Query('list') list: unknown,
    @Query('cursor') cursor: unknown,
    @Query() query: Record<string, unknown>,
  ) {
    const view = favoriteViewSchema.parse(query);
    return this.favorites.list(user, ctx.locale, text(list), text(cursor), view);
  }

  @Get('ids')
  async ids(
    @CurrentUser() user: AuthUser,
    @Query(new ZodBodyPipe(favoriteIdsSchema)) query: z.output<typeof favoriteIdsSchema>,
  ) {
    return { ids: await this.favorites.contains(user, query.ids) };
  }

  @Put('notify')
  @HttpCode(HttpStatus.NO_CONTENT)
  async notifyAll(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(notifySchema)) body: z.output<typeof notifySchema>,
  ) {
    await this.favorites.setNotifyAll(user, body.notify);
  }

  @Put(':listingId')
  add(
    @CurrentUser() user: AuthUser,
    @Param('listingId') listingId: string,
    @Body(new ZodBodyPipe(favoriteAddSchema)) body: z.output<typeof favoriteAddSchema>,
  ) {
    return this.favorites.add(user, listingId, body);
  }

  /** İlan sayfasındaki not kutusu: favoride mi ve notu. */
  @Get(':listingId')
  one(@CurrentUser() user: AuthUser, @Param('listingId') listingId: string) {
    return this.favorites.one(user, listingId);
  }

  @Patch(':listingId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async update(
    @CurrentUser() user: AuthUser,
    @Param('listingId') listingId: string,
    @Body(new ZodBodyPipe(favoriteUpdateSchema)) body: z.output<typeof favoriteUpdateSchema>,
  ) {
    await this.favorites.update(user, listingId, body);
  }

  @Delete(':listingId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('listingId') listingId: string) {
    await this.favorites.remove(user, listingId);
  }
}

/** Favori listeleri ("Araba bakıyorum" gibi). */
@Controller('v1/me/favorite-lists')
export class FavoriteListsController {
  constructor(private readonly favorites: FavoritesService) {}

  @Get()
  lists(@CurrentUser() user: AuthUser) {
    return this.favorites.lists(user);
  }

  @Post()
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(favoriteListSchema)) body: z.output<typeof favoriteListSchema>,
  ) {
    return this.favorites.createList(user, body.name);
  }

  @Patch(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async rename(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(favoriteListSchema)) body: z.output<typeof favoriteListSchema>,
  ) {
    await this.favorites.renameList(user, id, body.name);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.favorites.removeList(user, id);
  }
}
