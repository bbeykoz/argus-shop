import { isMarket, type Market } from '@argus/types';
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { AppException } from '../common/app.exception.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { ReconciliationService } from './reconciliation.service.js';
import { WithdrawalsService } from './withdrawals.service.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';

const withdrawalSchema = z.strictObject({
  amountMinor: z.number().int().positive().refine(Number.isSafeInteger),
});
const rejectSchema = z.strictObject({ note: z.string().trim().min(3).max(500) });
const UUID = /^[0-9a-f-]{36}$/;

const marketOf = (value: string): Market => {
  const code = value.toUpperCase();
  if (!isMarket(code)) throw new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
  return code;
};
const pageOf = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};

/** Satıcı cüzdanı (Faz 5e, ADR-0034). */
@AllowSuspended()
@Controller('v1/me')
export class WalletController {
  constructor(private readonly withdrawals: WithdrawalsService) {}

  @Get('wallet')
  wallet(@CurrentUser() user: AuthUser) {
    return this.withdrawals.wallet(user);
  }

  @Get('wallet/transactions')
  transactions(@CurrentUser() user: AuthUser, @Query('cursor') cursor: unknown) {
    return this.withdrawals.transactions(
      user,
      typeof cursor === 'string' && UUID.test(cursor) ? cursor : undefined,
    );
  }

  @Get('withdrawals')
  list(@CurrentUser() user: AuthUser) {
    return this.withdrawals.list(user);
  }

  /** Para çekme: KYC 2 (kimlik + doğrulanmış IBAN) ve kuruluş kaydı. */
  @Post('withdrawals')
  @RequireKycLevel(2)
  request(
    @CurrentUser() user: AuthUser,
    @Headers('idempotency-key') key: string | undefined,
    @Body(new ZodBodyPipe(withdrawalSchema)) body: z.output<typeof withdrawalSchema>,
  ) {
    return this.withdrawals.request(user, key, body);
  }
}

/** Para çekme onayı ve mutabakat farkları: yönetici, yalnızca yetkili olduğu market. */
@RequireStaff('ADMIN')
@Controller('v1/admin/:market')
export class FinanceAdminController {
  constructor(
    private readonly withdrawals: WithdrawalsService,
    private readonly reconciliation: ReconciliationService,
  ) {}

  @Get('withdrawals')
  queue(@Param('market') market: string) {
    return this.withdrawals.reviewQueue(marketOf(market));
  }

  @Post('withdrawals/:id/approve')
  @HttpCode(HttpStatus.OK)
  approve(@Param('market') market: string, @Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.withdrawals.approve(marketOf(market), id, user.userId);
  }

  @Post('withdrawals/:id/reject')
  @HttpCode(HttpStatus.OK)
  reject(
    @Param('market') market: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body(new ZodBodyPipe(rejectSchema)) body: z.output<typeof rejectSchema>,
  ) {
    return this.withdrawals.reject(marketOf(market), id, user.userId, body.note);
  }

  @Get('reconciliation/issues')
  issues(@Param('market') market: string, @Query('page') page: unknown) {
    return this.reconciliation.openIssues(marketOf(market), pageOf(page));
  }
}
