import { Body, Controller, Get, Headers, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireKycLevel } from '../kyc/require-kyc.guard.js';
import { WithdrawalsService } from './withdrawals.service.js';
import { AllowSuspended } from '../penalties/account-standing.guard.js';

const withdrawalSchema = z.strictObject({
  amountMinor: z.number().int().positive().refine(Number.isSafeInteger),
});
const UUID = /^[0-9a-f-]{36}$/;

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
