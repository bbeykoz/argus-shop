import type { Market } from '@argus/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import type { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { Restrictable } from '../penalties/account-standing.guard.js';
import { reviewReportSchema, type ReviewReportInput } from '../reviews/reviews.schemas.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { questionDecisionSchema, questionTextSchema } from './questions.schemas.js';
import { QuestionsService } from './questions.service.js';

type TextInput = z.output<typeof questionTextSchema>;

const cursorOf = (value: unknown) =>
  typeof value === 'string' && value.length <= 64 ? value : undefined;
const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};
const marketOf = (value: string) => value.toUpperCase() as Market;

/** İlanın herkese açık soruları (giydirme e3, ADR-0108). */
@Controller('v1/listings/:id/questions')
export class ListingQuestionsController {
  constructor(private readonly questions: QuestionsService) {}

  /** Önbelleksiz: soran ve cevaplayan yeni metni hemen görür, gizlenen soru hemen kaybolur. */
  @Public()
  @Get()
  list(@Ctx() ctx: RequestContext, @Param('id') id: string, @Query('cursor') cursor: unknown) {
    return this.questions.list(ctx.market, id, cursorOf(cursor));
  }

  @Restrictable()
  @Post()
  ask(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(questionTextSchema)) body: TextInput,
  ) {
    return this.questions.ask(user, ctx.locale, id, body.text);
  }
}

/** Satıcının cevabı ve şikâyet. */
@Controller('v1/questions')
export class QuestionsController {
  constructor(private readonly questions: QuestionsService) {}

  @Restrictable()
  @Post(':id/answer')
  @HttpCode(HttpStatus.OK)
  answer(
    @CurrentUser() user: AuthUser,
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(questionTextSchema)) body: TextInput,
  ) {
    return this.questions.answer(user, ctx.locale, id, body.text);
  }

  @Post(':id/report')
  @HttpCode(HttpStatus.NO_CONTENT)
  async report(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(reviewReportSchema)) body: ReviewReportInput,
  ) {
    await this.questions.report(user, id, body);
  }
}

/** Şikâyet edilen sorular (yalnızca yetkili olunan market). */
@RequireStaff('MODERATOR')
@Controller('v1/admin/:market/questions')
export class QuestionModerationController {
  constructor(private readonly questions: QuestionsService) {}

  @Get()
  queue(@Param('market') market: string, @Query('page') page: unknown) {
    return this.questions.queue(marketOf(market), pageOf(page));
  }

  @Post(':id/decide')
  @HttpCode(HttpStatus.OK)
  decide(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(questionDecisionSchema)) body: z.output<typeof questionDecisionSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.questions.decide(marketOf(market), id, body.decision, body.note, user, meta);
  }
}
