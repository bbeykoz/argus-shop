import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { Public } from '../auth/decorators.js';
import { CachePublic } from '../common/cache-control.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { PropertyIndexService } from './property-index.service.js';

const slug = z.string().regex(/^[a-z0-9-]{1,80}$/);
const viewQuerySchema = z
  .strictObject({ city: slug.optional(), district: slug.optional() })
  .refine((query) => query.city !== undefined || query.district === undefined, {
    path: ['city'],
  });

/** Emlak endeksi (ADR-0132): herkese açık, toplu fiyat bilgisi. */
@Public()
@Controller('v1/property-index')
export class PropertyIndexController {
  constructor(private readonly propertyIndex: PropertyIndexService) {}

  @CachePublic('search')
  @Get()
  view(
    @Ctx() ctx: RequestContext,
    @Query(new ZodBodyPipe(viewQuerySchema)) query: z.output<typeof viewQuerySchema>,
  ) {
    const slugs = [query.city, query.district].filter((part) => part !== undefined);
    return this.propertyIndex.view(ctx.market, ctx.locale, slugs);
  }

  /** Site haritası: fiyatı bilinen yerler. */
  @CachePublic('sitemap')
  @Get('places')
  places(@Ctx() ctx: RequestContext) {
    return this.propertyIndex.listed(ctx.market);
  }
}
