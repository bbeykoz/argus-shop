import { createTranslator } from '@argus/i18n';
import { Controller, Get } from '@nestjs/common';
import { Public } from '../auth/decorators.js';
import { Ctx, marketSummary, type RequestContext } from '../context/request-context.js';

/** Faz 0 "merhaba dünya": market ve dil çözümlemesinin uçtan uca çalıştığını gösterir. */
@Public()
@Controller('v1/hello')
export class HelloController {
  @Get()
  hello(@Ctx() ctx: RequestContext) {
    const t = createTranslator(ctx.locale);
    return {
      message: t('common.hello', { market: t(`common.market.${ctx.market}`) }),
      ...marketSummary(ctx),
    };
  }
}
