import { PENALTY_LEVELS, PENALTY_REASONS, type PenaltyReason } from '@argus/config';
import type { Market } from '@argus/types';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff } from '../staff/staff.guard.js';
import { AllowSuspended } from './account-standing.guard.js';
import { PenaltiesService } from './penalties.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const page = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};

export const appealSchema = z.strictObject({
  statement: z.string().trim().min(20).max(2000),
});

/** Gerekçe kullanıcıya gider (DSA md. 17): olgular ve dayanak yazılmalı. */
export const penaltyApplySchema = z.strictObject({
  level: z.enum(PENALTY_LEVELS),
  reason: z.enum(PENALTY_REASONS),
  statement: z.string().trim().min(20).max(2000),
  days: z.number().int().min(1).optional(),
  listingId: z.uuid().optional(),
});

export const penaltyRevokeSchema = z.strictObject({
  note: z.string().trim().min(10).max(1000),
});

export const appealDecisionSchema = z.strictObject({
  outcome: z.enum(['UPHELD', 'REVOKED']),
  note: z.string().trim().min(20).max(1000),
});

/** Kullanıcının yaptırımları ve itirazı; askıya alınan hesap da kullanır. */
@AllowSuspended()
@Controller('v1/me/penalties')
export class MyPenaltiesController {
  constructor(private readonly penalties: PenaltiesService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.penalties.mine(user);
  }

  @Post(':id/appeal')
  @HttpCode(HttpStatus.NO_CONTENT)
  async appeal(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(appealSchema)) body: z.output<typeof appealSchema>,
    @Meta() meta: RequestMeta,
  ) {
    await this.penalties.appeal(user, id, body.statement, meta);
  }
}

/** Yaptırım kararı (Faz 7e, ADR-0048): moderatör, yalnızca yetkili olduğu market. */
@RequireStaff('MODERATOR')
@Controller('v1/admin/:market')
export class PenaltiesModerationController {
  constructor(private readonly penalties: PenaltiesService) {}

  @Get('users/:userId/penalties')
  history(
    @Param('market') m: string,
    @Param('userId') userId: string,
    @Query('reason') reason: unknown,
  ) {
    const known = (PENALTY_REASONS as readonly unknown[]).includes(reason);
    return this.penalties.history(
      marketOf(m),
      userId,
      known ? (reason as PenaltyReason) : undefined,
    );
  }

  @Post('users/:userId/penalties')
  apply(
    @Param('market') m: string,
    @Param('userId') userId: string,
    @Body(new ZodBodyPipe(penaltyApplySchema)) body: z.output<typeof penaltyApplySchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.penalties.apply(marketOf(m), userId, body, user, meta);
  }

  @Post('penalties/:id/revoke')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revoke(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(penaltyRevokeSchema)) body: z.output<typeof penaltyRevokeSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.penalties.revoke(marketOf(m), id, body.note, user, meta);
  }

  @Get('penalty-appeals')
  appeals(@Param('market') m: string, @Query('page') p: unknown) {
    return this.penalties.appealQueue(marketOf(m), page(p));
  }

  @Get('penalty-appeals/:id')
  appealDetail(@Param('market') m: string, @Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.penalties.appealDetail(marketOf(m), id, user);
  }

  @Post('penalty-appeals/:id/decide')
  @HttpCode(HttpStatus.NO_CONTENT)
  async decide(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(appealDecisionSchema)) body: z.output<typeof appealDecisionSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.penalties.decideAppeal(marketOf(m), id, body, user, meta);
  }
}
