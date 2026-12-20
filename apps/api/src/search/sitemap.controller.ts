import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { Public } from '../auth/decorators.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { SitemapService } from './sitemap.service.js';
import { CachePublic } from '../common/cache-control.js';

/** Site haritası kaynağı: web `sitemap.xml` dosyalarını bundan üretir (ADR-0022). */
@Public()
@CachePublic('sitemap')
@Controller('v1/sitemap')
export class SitemapController {
  constructor(private readonly sitemap: SitemapService) {}

  @Get('categories')
  categories(@Ctx() ctx: RequestContext) {
    return this.sitemap.categories(ctx.market);
  }

  @Get('listings')
  days(@Ctx() ctx: RequestContext) {
    return this.sitemap.days(ctx.market);
  }

  @Get('listings/:day/:page')
  listings(
    @Ctx() ctx: RequestContext,
    @Param('day') day: string,
    @Param('page', ParseIntPipe) page: number,
  ) {
    return this.sitemap.listings(ctx.market, day, page);
  }
}
