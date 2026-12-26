import { isMarket, type Market } from '@argus/types';
import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RequestWithAuth } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { ENV, type Env } from '../config/env.js';
import { DatabaseRouter } from '../infra/database-router.js';

export const STAFF_ROLES = [
  'MODERATOR',
  'CATALOG_ADMIN',
  'ADMIN',
  'SUPPORT',
  'ARBITER',
  'RISK',
  'FINANCE',
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export const STAFF_ROLE = 'argus:staffRole';

/**
 * Personel ucu: sayılan rollerden biri yeter. ADMIN her rolün yetkisine sahiptir. Yol parametresi
 * `:market` varsa personel o marketi yönetebilmelidir (ADR-0010).
 */
export const RequireStaff = (...roles: [StaffRole, ...StaffRole[]]) =>
  SetMetadata(STAFF_ROLE, roles);

interface StaffRequest extends RequestWithAuth {
  params?: Record<string, string>;
}

/** Yol parametresindeki market (`tr`, `bg`). */
export function routeMarket(params: Record<string, string> | undefined): Market | undefined {
  const value = params?.market?.toUpperCase();
  return isMarket(value) ? value : undefined;
}

@Injectable()
export class StaffGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly databases: DatabaseRouter,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<readonly StaffRole[] | undefined>(
      STAFF_ROLE,
      [context.getHandler(), context.getClass()],
    );
    if (!required?.length) return true;
    const request = context.switchToHttp().getRequest<StaffRequest>();
    const auth = request.authUser;
    if (!auth) return false;

    // Rol ve 2FA her istekte veritabanından okunur: geri alınan yetki hemen geçersizleşir.
    const db = this.databases.db(auth.market);
    const [user, session] = await Promise.all([
      db.user.findUnique({
        where: { id: auth.userId },
        select: { status: true, staffRoles: true, staffMarkets: true },
      }),
      db.session.findUnique({ where: { id: auth.sessionId }, select: { secondFactorAt: true } }),
    ]);
    const roles = user?.status === 'ACTIVE' ? user.staffRoles : [];
    if (!roles.includes('ADMIN') && !required.some((role) => roles.includes(role))) {
      throw new AppException('staff.errors.forbidden', HttpStatus.FORBIDDEN);
    }
    if (!session?.secondFactorAt && !this.env.TRIAL_LOGIN_DOMAIN) {
      throw new AppException('staff.errors.secondFactorRequired', HttpStatus.FORBIDDEN);
    }
    if ('market' in (request.params ?? {})) {
      const market = routeMarket(request.params);
      if (!market) throw new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
      if (!user?.staffMarkets.includes(market)) {
        throw new AppException('staff.errors.marketForbidden', HttpStatus.FORBIDDEN);
      }
    }
    return true;
  }
}
