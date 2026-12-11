import type { Market } from '@argus/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { InvoicesQueue } from './invoices.queue.js';
import { InvoicesService } from './invoices.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};
const STATUSES = ['PENDING', 'ISSUED', 'FAILED', 'CANCELLED'] as const;
const statusOf = (value: unknown) => STATUSES.find((s) => s === value);
const periodOf = (value: unknown) =>
  typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value) ? value : undefined;

export const invoiceRunSchema = z.strictObject({
  period: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
});
export const invoiceCancelSchema = z.strictObject({
  note: z.string().trim().min(10).max(500),
});

/** Satıcının kendi komisyon faturaları (Faz 8d, ADR-0055). */
@Controller('v1/me/invoices')
export class MyInvoicesController {
  constructor(private readonly invoices: InvoicesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('page') page: unknown) {
    return this.invoices.listMine(user, pageOf(page));
  }

  @Post(':id/download')
  @HttpCode(HttpStatus.OK)
  download(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.invoices.downloadMine(user, id);
  }
}

/** Finans görevlisinin fatura ekranı: liste, elle dönem çalıştırma, yeniden deneme, iptal. */
@RequireStaff('FINANCE')
@Controller('v1/admin/:market/invoices')
export class AdminInvoicesController {
  constructor(
    private readonly invoices: InvoicesService,
    private readonly queue: InvoicesQueue,
  ) {}

  @Get()
  list(
    @Param('market') market: string,
    @Query('status') status: unknown,
    @Query('period') period: unknown,
    @Query('page') page: unknown,
  ) {
    const filter = statusOf(status);
    const month = periodOf(period);
    return this.invoices.list(marketOf(market), {
      ...(filter ? { status: filter } : {}),
      ...(month ? { period: month } : {}),
      page: pageOf(page),
    });
  }

  @Post('run')
  @HttpCode(HttpStatus.ACCEPTED)
  async run(
    @Param('market') market: string,
    @Body(new ZodBodyPipe(invoiceRunSchema)) body: z.infer<typeof invoiceRunSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    const ids = await this.invoices.runByStaff(marketOf(market), body.period, user, meta);
    await this.queue.enqueueIssue(marketOf(market), ids);
    return { created: ids.length };
  }

  @Post(':id/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  async retry(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    const invoiceId = await this.invoices.retry(marketOf(market), id, user, meta);
    await this.queue.enqueueIssue(marketOf(market), [invoiceId], true);
    return { status: 'queued' };
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancel(
    @Param('market') market: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(invoiceCancelSchema)) body: z.infer<typeof invoiceCancelSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.invoices.cancel(marketOf(market), id, body.note, user, meta);
    return { status: 'CANCELLED' };
  }

  @Post(':id/download')
  @HttpCode(HttpStatus.OK)
  download(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.invoices.download(marketOf(market), id, user, meta);
  }
}
