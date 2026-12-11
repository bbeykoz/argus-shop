import type { Market } from '@argus/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { FinanceDashboardService } from './finance-dashboard.service.js';
import {
  type CommandView,
  FinanceOpsService,
  type IssueView,
  WITHDRAWAL_VIEWS,
  type WithdrawalView,
} from './finance-ops.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};
const text = (value: unknown) => (typeof value === 'string' ? value.slice(0, 10) : undefined);
const withdrawalView = (value: unknown): WithdrawalView =>
  WITHDRAWAL_VIEWS.includes(value as WithdrawalView) ? (value as WithdrawalView) : 'REVIEW';
const commandView = (value: unknown): CommandView => (value === 'RESOLVED' ? 'RESOLVED' : 'FAILED');
const issueView = (value: unknown): IssueView => (value === 'resolved' ? 'resolved' : 'open');

/** Ret gerekçesi satıcıya gider; çözüm notu iç kayıttır. */
export const withdrawalRejectSchema = z.strictObject({ note: z.string().trim().min(10).max(500) });
export const financeNoteSchema = z.strictObject({ note: z.string().trim().min(10).max(500) });

/**
 * Finans (Faz 8b, ADR-0053): pano, çekim onayı, başarısız kuruluş komutları, mutabakat farkları.
 * FINANCE rolü (ADMIN her rolü kapsar), yalnızca yetkili olduğu market.
 */
@RequireStaff('FINANCE')
@Controller('v1/admin/:market')
export class FinanceController {
  constructor(
    private readonly dashboard: FinanceDashboardService,
    private readonly ops: FinanceOpsService,
  ) {}

  @Get('finance/overview')
  overview(@Param('market') m: string, @Query('from') from: unknown, @Query('to') to: unknown) {
    return this.dashboard.overview(marketOf(m), { from: text(from), to: text(to) });
  }

  @Get('withdrawals')
  withdrawals(@Param('market') m: string, @Query('status') s: unknown, @Query('page') p: unknown) {
    return this.ops.withdrawalQueue(marketOf(m), withdrawalView(s), pageOf(p));
  }

  @Post('withdrawals/:id/approve')
  @HttpCode(HttpStatus.OK)
  approve(
    @Param('market') m: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.ops.approveWithdrawal(marketOf(m), id, user, meta);
  }

  @Post('withdrawals/:id/reject')
  @HttpCode(HttpStatus.OK)
  reject(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(withdrawalRejectSchema)) body: z.output<typeof withdrawalRejectSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.ops.rejectWithdrawal(marketOf(m), id, body.note, user, meta);
  }

  @Get('payment-commands')
  commands(@Param('market') m: string, @Query('view') v: unknown, @Query('page') p: unknown) {
    return this.ops.commands(marketOf(m), commandView(v), pageOf(p));
  }

  @Post('payment-commands/:id/retry')
  @HttpCode(HttpStatus.NO_CONTENT)
  async retry(
    @Param('market') m: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.ops.retryCommand(marketOf(m), id, user, meta);
  }

  @Post('payment-commands/:id/resolve')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resolveCommand(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(financeNoteSchema)) body: z.output<typeof financeNoteSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.ops.resolveCommand(marketOf(m), id, body.note, user, meta);
  }

  @Get('reconciliation/issues')
  issues(@Param('market') m: string, @Query('view') v: unknown, @Query('page') p: unknown) {
    return this.ops.issues(marketOf(m), issueView(v), pageOf(p));
  }

  @Post('reconciliation/issues/:id/resolve')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resolveIssue(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(financeNoteSchema)) body: z.output<typeof financeNoteSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.ops.resolveIssue(marketOf(m), id, body.note, user, meta);
  }
}
