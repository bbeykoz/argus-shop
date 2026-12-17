import { SUPPORT_CATEGORIES } from '@argus/config';
import type { Market } from '@argus/types';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { LiveChatService } from './live-chat.service.js';
import { DESK_VIEWS, SupportDeskService, type DeskView } from './support-desk.service.js';
import {
  createTicketSchema,
  deskCloseSchema,
  deskMessageSchema,
  deskUpdateSchema,
  supportUploadSchema,
  ticketMessageSchema,
  ticketRatingSchema,
  type CreateTicketInput,
  type DeskMessageInput,
  type DeskUpdateInput,
  type SupportUploadInput,
  type TicketMessageInput,
  type TicketRatingInput,
} from './support.schemas.js';
import { SupportService } from './support.service.js';

const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};
const categoryOf = (value: unknown) =>
  typeof value === 'string' && (SUPPORT_CATEGORIES as readonly string[]).includes(value)
    ? value
    : undefined;
const deskViewOf = (value: unknown): DeskView =>
  typeof value === 'string' && (DESK_VIEWS as readonly string[]).includes(value)
    ? (value as DeskView)
    : 'unassigned';
const marketOf = (value: string) => value.toUpperCase() as Market;

/**
 * Destek talepleri, kullanıcı tarafı (Faz 8j, ADR-0062). Askıdaki ve kısıtlı hesap da destek
 * alır (hesap sorunları ve itirazlar bu kanaldan da yürür).
 */
@AllowSuspended()
@Controller('v1/support')
export class SupportController {
  constructor(
    private readonly support: SupportService,
    private readonly liveChat: LiveChatService,
  ) {}

  @Post('uploads')
  @HttpCode(HttpStatus.OK)
  upload(
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(supportUploadSchema)) body: SupportUploadInput,
  ) {
    return this.support.createUpload(user, body);
  }

  @Get('live-chat')
  @Header('Cache-Control', 'no-store')
  chat(@CurrentUser() user: AuthUser) {
    return this.liveChat.status(user);
  }

  @Get('tickets')
  @Header('Cache-Control', 'no-store')
  list(@CurrentUser() user: AuthUser, @Query('view') view: unknown, @Query('page') page: unknown) {
    return this.support.list(user, view === 'closed' ? 'closed' : 'open', pageOf(page));
  }

  @Post('tickets')
  create(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Body(new ZodBodyPipe(createTicketSchema)) body: CreateTicketInput,
  ) {
    return this.support.create(user, ctx.locale, body);
  }

  @Get('tickets/:id')
  @Header('Cache-Control', 'no-store')
  detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.support.detail(user, id);
  }

  @Post('tickets/:id/messages')
  @HttpCode(HttpStatus.OK)
  reply(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(ticketMessageSchema)) body: TicketMessageInput,
  ) {
    return this.support.reply(user, id, body);
  }

  @Post('tickets/:id/close')
  @HttpCode(HttpStatus.OK)
  close(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.support.close(user, id);
  }

  @Post('tickets/:id/rating')
  @HttpCode(HttpStatus.OK)
  rate(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(ticketRatingSchema)) body: TicketRatingInput,
  ) {
    return this.support.rate(user, id, body);
  }
}

/** Destek masası: SUPPORT rolü, yalnızca yetkili olunan market. */
@RequireStaff('SUPPORT')
@Controller('v1/admin/:market/support')
export class SupportDeskController {
  constructor(private readonly desk: SupportDeskService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  queue(
    @Param('market') market: string,
    @Query() query: Record<string, unknown>,
    @CurrentUser() user: AuthUser,
  ) {
    return this.desk.queue(
      marketOf(market),
      user,
      deskViewOf(query.view),
      categoryOf(query.category),
      pageOf(query.page),
    );
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  detail(@Param('market') market: string, @Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.desk.detail(marketOf(market), id, user);
  }

  @Post(':id/claim')
  @HttpCode(HttpStatus.OK)
  claim(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.desk.claim(marketOf(market), id, user, meta);
  }

  @Post(':id/release')
  @HttpCode(HttpStatus.OK)
  release(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.desk.release(marketOf(market), id, user, meta);
  }

  @Post(':id/messages')
  @HttpCode(HttpStatus.OK)
  reply(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(deskMessageSchema)) body: DeskMessageInput,
    @CurrentUser() user: AuthUser,
  ) {
    return this.desk.reply(marketOf(market), id, user, body);
  }

  @Patch(':id')
  update(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(deskUpdateSchema)) body: DeskUpdateInput,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.desk.update(marketOf(market), id, user, body, meta);
  }

  @Post(':id/close')
  @HttpCode(HttpStatus.OK)
  close(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(deskCloseSchema)) body: z.output<typeof deskCloseSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.desk.close(marketOf(market), id, user, body.body, meta);
  }
}
