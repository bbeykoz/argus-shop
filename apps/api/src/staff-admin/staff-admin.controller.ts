import { MARKETS, type Market } from '@argus/types';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { CurrentUser } from '../auth/decorators.js';
import { Meta, type RequestMeta } from '../common/request-meta.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import { RequireStaff, STAFF_ROLES } from '../staff/staff.guard.js';
import { AuditLogService } from './audit-log.service.js';
import { BusinessReviewService, type BusinessReviewView } from './business-review.service.js';
import { StaffUsersService } from './staff-users.service.js';
import { WorkQueuesService } from './work-queues.service.js';

const marketOf = (value: string) => value.toUpperCase() as Market;
const page = (value: unknown) => {
  const number = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(number) && number >= 0 && number < 1000 ? number : 0;
};
const text = (value: unknown, max = 200) =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined;

const USER_STATUSES = [
  'ACTIVE',
  'RESTRICTED',
  'SUSPENDED',
  'PENDING_DELETION',
  'DELETED',
  'BANNED',
] as const;
type UserStatusFilter = (typeof USER_STATUSES)[number];
const statusOf = (value: unknown) =>
  USER_STATUSES.includes(value as UserStatusFilter) ? (value as UserStatusFilter) : undefined;
const BUSINESS_VIEWS: readonly BusinessReviewView[] = ['PENDING', 'APPROVED', 'REJECTED'];
const businessViewOf = (value: unknown): BusinessReviewView =>
  BUSINESS_VIEWS.includes(value as BusinessReviewView) ? (value as BusinessReviewView) : 'PENDING';

/** Rol yoksa market listesi boş olmalı; rol varsa en az bir market (servis tekrar denetler). */
export const staffRolesSchema = z.strictObject({
  roles: z.array(z.enum(STAFF_ROLES)).max(STAFF_ROLES.length),
  markets: z.array(z.enum(MARKETS)).max(MARKETS.length),
});

export const businessRejectSchema = z.strictObject({
  note: z.string().trim().min(10).max(500),
});

/**
 * Kullanıcı arama ve ayrıntı (Faz 8a, ADR-0052): kullanıcıyla ilgilenen her personel rolü;
 * katalog yöneticisi hariç.
 */
@RequireStaff('MODERATOR', 'SUPPORT', 'ARBITER', 'RISK', 'FINANCE')
@Controller('v1/admin/:market/users')
export class StaffUsersController {
  constructor(private readonly users: StaffUsersService) {}

  @Get()
  search(
    @Param('market') m: string,
    @Query('q') q: unknown,
    @Query('status') status: unknown,
    @Query('staff') staff: unknown,
    @Query('page') p: unknown,
  ) {
    return this.users.search(marketOf(m), {
      q: text(q),
      status: statusOf(status),
      staffOnly: staff === '1',
      page: page(p),
    });
  }

  @Get(':id')
  detail(
    @Param('market') m: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.users.detail(marketOf(m), id, user, meta);
  }
}

/** Personel rolleri: yalnızca ADMIN (süper admin, proje sahibinin kararı 11.12.2026). */
@RequireStaff('ADMIN')
@Controller('v1/admin/:market')
export class StaffRolesController {
  constructor(
    private readonly users: StaffUsersService,
    private readonly auditLog: AuditLogService,
  ) {}

  @Put('users/:id/roles')
  roles(
    @Param('market') m: string,
    @Param('id') id: string,
    @Body(new ZodBodyPipe(staffRolesSchema)) body: z.output<typeof staffRolesSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.users.setRoles(marketOf(m), id, body, user, meta);
  }

  @Get('audit-log')
  audit(
    @Param('market') m: string,
    @Query('action') action: unknown,
    @Query('actor') actor: unknown,
    @Query('target') target: unknown,
    @Query('from') from: unknown,
    @Query('to') to: unknown,
    @Query('page') p: unknown,
  ) {
    return this.auditLog.list(marketOf(m), {
      action: text(action, 60),
      actor: text(actor, 60),
      target: text(target, 60),
      from: text(from, 10),
      to: text(to, 10),
      page: page(p),
    });
  }
}

/** Kurumsal belge incelemesi (KYC seviye 3): uyum ve dolandırıcılık önleme, RISK rolü. */
@RequireStaff('RISK')
@Controller('v1/admin/:market/business-reviews')
export class BusinessReviewController {
  constructor(private readonly reviews: BusinessReviewService) {}

  @Get()
  queue(@Param('market') m: string, @Query('status') status: unknown, @Query('page') p: unknown) {
    return this.reviews.queue(marketOf(m), businessViewOf(status), page(p));
  }

  @Get(':userId')
  detail(
    @Param('market') m: string,
    @Param('userId') userId: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    return this.reviews.detail(marketOf(m), userId, user, meta);
  }

  @Post(':userId/approve')
  @HttpCode(HttpStatus.NO_CONTENT)
  async approve(
    @Param('market') m: string,
    @Param('userId') userId: string,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.reviews.approve(marketOf(m), userId, user, meta);
  }

  @Post(':userId/reject')
  @HttpCode(HttpStatus.NO_CONTENT)
  async reject(
    @Param('market') m: string,
    @Param('userId') userId: string,
    @Body(new ZodBodyPipe(businessRejectSchema)) body: z.output<typeof businessRejectSchema>,
    @CurrentUser() user: AuthUser,
    @Meta() meta: RequestMeta,
  ) {
    await this.reviews.reject(marketOf(m), userId, body.note, user, meta);
  }
}

/** Panel özetindeki bekleyen işler (vitrin 3): herkes yalnızca rolünün kuyruklarını görür. */
@RequireStaff(...STAFF_ROLES)
@Controller('v1/admin/:market/work-queues')
export class WorkQueuesController {
  constructor(private readonly queues: WorkQueuesService) {}

  @Get()
  counts(@Param('market') m: string, @CurrentUser() user: AuthUser) {
    return this.queues.counts(marketOf(m), user);
  }
}
