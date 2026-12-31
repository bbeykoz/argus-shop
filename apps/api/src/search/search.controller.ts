import { WORLD_IDS } from '@argus/config';
import { Controller, Get, Param, Query } from '@nestjs/common';
import { z } from 'zod';
import { Public } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { PriceInsightService } from './price-insight.service.js';
import {
  distributionQuerySchema,
  searchQuerySchema,
  suggestQuerySchema,
  type SearchParams,
} from './search.schemas.js';
import { SearchService } from './search.service.js';
import { CachePublic } from '../common/cache-control.js';

const showcaseQuerySchema = z.strictObject({
  category: z.uuid().optional(),
  /** Sık ızgaralı sayfa ayarlanandan fazlasını ister; üst sınır ayardakiyle aynı. */
  size: z.coerce.number().int().min(1).max(48).optional(),
});

/** Haftanın fırsatları (ADR-0131): dünya sekmesi, sayfa; `distinct` satıcı başına tek ilan. */
const dealsQuerySchema = z.strictObject({
  world: z.enum(WORLD_IDS).optional(),
  page: z.coerce.number().int().min(1).max(50).default(1),
  size: z.coerce.number().int().min(1).max(48).default(24),
  distinct: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .default(false),
});

/** Herkese açık arama: bulunulan marketin yayındaki ilanları (ADR-0020). */
@Public()
@CachePublic('search')
@Controller('v1/search')
export class SearchController {
  constructor(
    private readonly search: SearchService,
    private readonly insights: PriceInsightService,
  ) {}

  @Get()
  find(@Ctx() ctx: RequestContext, @Query(new ZodBodyPipe(searchQuerySchema)) query: SearchParams) {
    return this.search.search(ctx.market, ctx.locale, query);
  }

  /** Vitrin (Faz 8e): ana sayfada bütün market; `category` ile bölüm vitrini (Faz 8g). */
  @Get('showcase')
  showcase(
    @Ctx() ctx: RequestContext,
    @Query(new ZodBodyPipe(showcaseQuerySchema)) query: z.output<typeof showcaseQuerySchema>,
  ) {
    return this.search.showcase(ctx.market, ctx.locale, query.category, query.size);
  }

  /** Haftanın fırsatları (ADR-0131): fiyatı bu hafta gerçekten düşen ilanlar. */
  @Get('deals')
  deals(
    @Ctx() ctx: RequestContext,
    @Query(new ZodBodyPipe(dealsQuerySchema)) query: z.output<typeof dealsQuerySchema>,
  ) {
    return this.search.deals(ctx.market, ctx.locale, query);
  }

  /** Aralık seçicinin çubukları ve canlı ilan sayısı (giydirme b3). */
  @Get('distribution')
  distribution(
    @Ctx() ctx: RequestContext,
    @Query(new ZodBodyPipe(distributionQuerySchema))
    query: z.output<typeof distributionQuerySchema>,
  ) {
    return this.search.distribution(ctx.market, ctx.locale, query.attribute, query.search);
  }

  /** Haritada arama (giydirme b4): ilçe başına ilan sayısı ve en düşük fiyat. */
  @Get('map')
  map(@Ctx() ctx: RequestContext, @Query(new ZodBodyPipe(searchQuerySchema)) query: SearchParams) {
    return this.search.map(ctx.market, ctx.locale, query);
  }

  /** "Bu fiyat iyi mi?" (rakip 1): ilanın fiyatı benzer yayındaki ilanlarla. */
  @Get('price-insight/:id')
  priceInsight(@Ctx() ctx: RequestContext, @Param('id') id: string) {
    return this.insights.forListing(ctx.market, ctx.locale, id);
  }

  @Get('suggest')
  suggest(
    @Ctx() ctx: RequestContext,
    @Query(new ZodBodyPipe(suggestQuerySchema)) query: z.output<typeof suggestQuerySchema>,
  ) {
    return this.search.suggest(ctx.market, ctx.locale, query.q);
  }
}
