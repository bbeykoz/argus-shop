import { FAQ_CUSTOM_MAX, FAQ_TOPICS } from '@argus/config';
import { localeSchema, type Market } from '@argus/types';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser, Public } from '../auth/decorators.js';
import { CachePublic } from '../common/cache-control.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { FaqService } from './faq.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const topicSchema = z.enum(FAQ_TOPICS);

export const faqItemSchema = z.strictObject({
  topic: topicSchema,
  hidden: z.boolean(),
  texts: z
    .array(
      z.strictObject({
        locale: localeSchema,
        question: z.string().trim().min(5).max(200),
        answer: z.string().trim().min(10).max(2000),
      }),
    )
    .max(3),
});

export const faqOrderSchema = z.strictObject({
  topic: topicSchema,
  refs: z
    .array(z.string().min(1).max(40))
    .min(1)
    .max(FAQ_CUSTOM_MAX + 40),
});

/** Sık sorulan sorular (ADR-0153): market ve dil istekten. */
@Public()
@CachePublic('settings')
@Controller('v1/faq')
export class FaqController {
  constructor(private readonly faq: FaqService) {}

  @Get()
  list(@Ctx() ctx: RequestContext) {
    return this.faq.list(ctx.market, ctx.locale);
  }
}

/** Soruların yönetimi: yalnızca ADMIN; her değişiklik denetim kaydına yazılır. */
@RequireStaff('ADMIN')
@Controller('v1/admin/:market/faq')
export class FaqAdminController {
  constructor(private readonly faq: FaqService) {}

  @Get()
  view(@Param('market') market: string) {
    return this.faq.adminView(marketOf(market));
  }

  @Put('order')
  @HttpCode(HttpStatus.NO_CONTENT)
  async order(
    @Param('market') market: string,
    @Body(new ZodBodyPipe(faqOrderSchema)) body: z.output<typeof faqOrderSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.faq.order(marketOf(market), user, body.topic, body.refs, meta);
  }

  @Post('items')
  create(
    @Param('market') market: string,
    @Body(new ZodBodyPipe(faqItemSchema)) body: z.output<typeof faqItemSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.faq.create(marketOf(market), user, body, meta);
  }

  @Put('items/:ref')
  update(
    @Param('market') market: string,
    @Param('ref') ref: string,
    @Body(new ZodBodyPipe(faqItemSchema)) body: z.output<typeof faqItemSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.faq.update(marketOf(market), user, ref, body, meta);
  }

  @Delete('items/:ref')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Param('market') market: string,
    @Param('ref') ref: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.faq.remove(marketOf(market), user, ref, meta);
  }
}
