import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';
import { Public } from '../auth/decorators.js';
import { CachePublic } from '../common/cache-control.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { DeliveryStatsService } from './delivery-stats.service.js';

const recentQuerySchema = z.strictObject({
  /** Oyunun seçenek değeri (`game` alanı). */
  game: z.string().min(1).max(80).optional(),
});

/** "Son teslimatlar" bandı (giydirme e2): son dijital teslimler, kimliksiz. */
@Public()
@CachePublic('search')
@Controller('v1/digital/recent-deliveries')
export class RecentDeliveriesController {
  constructor(private readonly stats: DeliveryStatsService) {}

  @Get()
  async list(
    @Ctx() ctx: RequestContext,
    @Query(new ZodBodyPipe(recentQuerySchema)) query: z.output<typeof recentQuerySchema>,
  ) {
    return { items: await this.stats.recent(ctx.market, ctx.locale, query.game) };
  }
}
