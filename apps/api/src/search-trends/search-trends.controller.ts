import { Body, Controller, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { z } from 'zod';
import { Public } from '../auth/decorators.js';
import { CachePublic } from '../common/cache-control.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { SearchTrendsService } from './search-trends.service.js';

export const searchedSchema = z.strictObject({ q: z.string().min(1).max(200) });

/** Trend aramalar (ADR-0146): giriş gerektirmez; genel hız sınırı geçerlidir. */
@Public()
@Controller('v1/search-trends')
export class SearchTrendsController {
  constructor(private readonly trends: SearchTrendsService) {}

  @CachePublic('search')
  @Get()
  async list(@Ctx() ctx: RequestContext) {
    return { items: await this.trends.list(ctx.market) };
  }

  /** Arama sayfasından: sonuç veren metin araması. */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async searched(
    @Ctx() ctx: RequestContext,
    @Meta() meta: RequestMeta,
    @Body(new ZodBodyPipe(searchedSchema)) body: z.output<typeof searchedSchema>,
  ) {
    return { counted: await this.trends.record(ctx.market, ctx.locale, body.q, meta.ip) };
  }
}
