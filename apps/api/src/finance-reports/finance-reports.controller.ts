import type { Market } from '@argus/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { FinanceReportsQueue } from './finance-reports.queue.js';
import { FinanceReportsService } from './finance-reports.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const locale = z.string().max(5);

export const reportRequestSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.enum(['COMMISSION', 'SETTLEMENT', 'ADS']),
    from: isoDay.optional(),
    to: isoDay.optional(),
    locale,
  }),
  z.strictObject({ kind: z.literal('DAC7'), year: z.number().int(), locale }),
]);
export type ReportRequestBody = z.infer<typeof reportRequestSchema>;

/**
 * Finans raporları (Faz 8c, ADR-0054): dönemsel komisyon, kuruluş raporu karşılaştırması ve
 * DAC7 (yalnızca AB). İstek arka planda üretilir; indirme kısa ömürlü bağlantıyla ve denetlenir.
 */
@RequireStaff('FINANCE')
@Controller('v1/admin/:market/finance-reports')
export class FinanceReportsController {
  constructor(
    private readonly reports: FinanceReportsService,
    private readonly queue: FinanceReportsQueue,
  ) {}

  @Get()
  list(@Param('market') market: string, @Query('page') page: unknown) {
    return this.reports.list(marketOf(market), pageOf(page));
  }

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async request(
    @Param('market') market: string,
    @Body(new ZodBodyPipe(reportRequestSchema)) body: ReportRequestBody,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    const { locale: language, ...input } = body;
    const { report, created } = await this.reports.request(
      marketOf(market),
      input,
      language,
      user,
      meta,
    );
    if (created) await this.queue.enqueue(marketOf(market), report.id.replace(/^[a-z]{2}_/, ''));
    return report;
  }

  @Post(':id/download')
  @HttpCode(HttpStatus.OK)
  download(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.reports.download(marketOf(market), id, user, meta);
  }
}
