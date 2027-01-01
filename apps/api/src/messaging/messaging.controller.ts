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
import { AuthThrottle, CurrentUser } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { BlocksService } from './blocks.service.js';
import { ConversationsService } from './conversations.service.js';
import { MessageReportsService } from './message-reports.service.js';
import type { Market } from '@argus/types';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { RequireStaff } from '../staff/staff.guard.js';
import {
  blockSchema,
  messageReportResolveSchema,
  messageReportSchema,
  offerSchema,
  swapOfferSchema,
  sendMessageSchema,
  startConversationSchema,
} from './messaging.schemas.js';
import { OffersService } from './offers.service.js';
import { MessagePhotosService } from './message-photos.service.js';
import { photoRegisterSchema, photoUploadSchema } from '../listings/listings.schemas.js';
import { Delegable } from '../stores/store-delegation.js';

const text = (value: unknown) => (typeof value === 'string' ? value : undefined);

/**
 * Sohbetler (Faz 4a, ADR-0024). Sohbet ve ileti kimlikleri marketi taşır (`tr_<uuid>`). Yeni
 * sohbet, isteğin marketindeki (ilanın) ilan için açılır.
 */
@Controller('v1/conversations')
export class ConversationsController {
  constructor(
    private readonly conversations: ConversationsService,
    private readonly offers: OffersService,
    private readonly reports: MessageReportsService,
    private readonly photos: MessagePhotosService,
  ) {}

  @Delegable()
  @Get()
  inbox(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Query('cursor') cursor: unknown,
  ) {
    return this.conversations.inbox(user, ctx.locale, text(cursor));
  }

  @Delegable()
  @Get('unread')
  unread(@CurrentUser() user: AuthUser) {
    return this.conversations.unread(user);
  }

  @Post()
  start(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(startConversationSchema)) body: z.output<typeof startConversationSchema>,
  ) {
    return this.conversations.start(user, ctx.market, body);
  }

  @Delegable()
  @Get(':id')
  detail(@CurrentUser() user: AuthUser, @Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.conversations.detail(user, ctx.locale, id);
  }

  @Delegable()
  @Get(':id/messages')
  messages(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Query('before') before: unknown,
  ) {
    return this.conversations.messages(user, id, text(before));
  }

  @Delegable('message.sent')
  @Post(':id/messages')
  send(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(sendMessageSchema)) body: z.output<typeof sendMessageSchema>,
  ) {
    return this.conversations.send(user, id, body);
  }

  @Delegable()
  @Post(':id/read')
  @HttpCode(HttpStatus.NO_CONTENT)
  async read(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    await this.conversations.read(user, id);
  }

  /** Mesaj fotoğrafı için süreli, imzalı yükleme adresi. */
  @Delegable()
  @Post(':id/photos/uploads')
  @AuthThrottle()
  photoUpload(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(photoUploadSchema)) body: z.output<typeof photoUploadSchema>,
  ) {
    return this.photos.createUpload(user, id, body.contentType, body.size);
  }

  /** Yüklenen fotoğrafı işler ve ileti olarak gönderir. */
  @Delegable('message.photo_sent')
  @Post(':id/photos')
  @AuthThrottle()
  photo(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(photoRegisterSchema)) body: z.output<typeof photoRegisterSchema>,
  ) {
    return this.photos.send(user, id, body.key);
  }

  @Delegable('offer.created')
  @Post(':id/offers')
  offer(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(offerSchema)) body: z.output<typeof offerSchema>,
  ) {
    return this.offers.make(user, id, body.amountMinor);
  }

  /** Takas teklifi (ADR-0148): alıcı kendi ilanını karşılık verir. */
  @Post(':id/swap-offers')
  swapOffer(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(swapOfferSchema)) body: z.output<typeof swapOfferSchema>,
  ) {
    return this.offers.makeSwap(user, id, body);
  }

  @Delegable('message.reported')
  @Post(':id/reports')
  @HttpCode(HttpStatus.NO_CONTENT)
  @AuthThrottle()
  async report(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(messageReportSchema)) body: z.output<typeof messageReportSchema>,
  ) {
    await this.reports.report(user, id, body);
  }
}

/** Teklif yanıtları ve ödeme sayfası iskeleti. */
@Controller('v1/offers')
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  @Delegable('offer.accepted')
  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  accept(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.offers.accept(user, id);
  }

  @Delegable('offer.rejected')
  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  reject(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.offers.reject(user, id);
  }

  @Delegable('offer.withdrawn')
  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  withdraw(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.offers.withdraw(user, id);
  }

  @Get(':id/checkout')
  checkout(@CurrentUser() user: AuthUser, @Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.offers.checkout(user, ctx.locale, id);
  }
}

/** Engellenen kullanıcılar. */
@Controller('v1/blocks')
export class BlocksController {
  constructor(private readonly blocks: BlocksService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.blocks.list(user);
  }

  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  async block(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(blockSchema)) body: z.output<typeof blockSchema>,
  ) {
    await this.blocks.block(user, body.userId);
  }

  @Delete(':userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async unblock(@CurrentUser() user: AuthUser, @Param('userId') userId: string) {
    await this.blocks.unblock(user, userId);
  }
}

const marketOf = (value: string) => value.toUpperCase() as Market;
const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};

/** Mesaj şikâyeti kuyruğu (Faz 4f, ADR-0029): moderatör, yalnızca yetkili olduğu market. */
@RequireStaff('MODERATOR')
@Controller('v1/admin/:market/message-reports')
export class MessageReportsModerationController {
  constructor(private readonly reports: MessageReportsService) {}

  @Get()
  queue(@Param('market') market: string, @Query('page') page: unknown) {
    return this.reports.queue(marketOf(market), pageOf(page));
  }

  @Get(':id')
  detail(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.reports.detail(marketOf(market), id, user, meta);
  }

  @Post(':id/resolve')
  @HttpCode(HttpStatus.OK)
  resolve(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(messageReportResolveSchema))
    body: z.output<typeof messageReportResolveSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.reports.resolve(marketOf(market), id, body.decision, user, meta);
  }
}
