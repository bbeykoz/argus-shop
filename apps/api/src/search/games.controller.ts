import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/decorators.js';
import { CachePublic } from '../common/cache-control.js';
import { Ctx, type RequestContext } from '../context/request-context.js';
import { GamesService } from './games.service.js';

/** Tüm Oyunlar (giydirme e1): marketin oyunları, afişleri ve ilan sayıları. */
@Public()
@CachePublic('search')
@Controller('v1/games')
export class GamesController {
  constructor(private readonly games: GamesService) {}

  @Get()
  async list(@Ctx() ctx: RequestContext) {
    return { items: await this.games.list(ctx.market, ctx.locale) };
  }
}
