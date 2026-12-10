import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RequestWithAuth } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { STAFF_ROLE } from '../staff/staff.guard.js';
import { StandingService } from './standing.service.js';

export const ALLOW_SUSPENDED = 'argus:allowSuspended';
export const RESTRICTABLE = 'argus:restrictable';

/**
 * Askıya alınan veya kapatılan hesabın da kullanabildiği uç (siparişler, itiraz, cüzdan, gizlilik).
 * Controller'da verilip tek uçta `@AllowSuspended(false)` ile geri alınabilir.
 */
export const AllowSuspended = (allowed = true) => SetMetadata(ALLOW_SUSPENDED, allowed);

/** Kısıtlı hesabın kullanamadığı uç: yeni ilan yayını ve yeni sohbet (ADR-0048). */
export const Restrictable = () => SetMetadata(RESTRICTABLE, true);

const HOUR_MS = 3_600_000;

function standingError(
  status: 'RESTRICTED' | 'SUSPENDED' | 'BANNED',
  until: Date | null,
  now: Date,
): AppException {
  if (status === 'BANNED') {
    return new AppException('penalties.errors.banned', HttpStatus.FORBIDDEN);
  }
  const key = status === 'RESTRICTED' ? 'restricted' : 'suspended';
  if (!until) {
    return new AppException(`penalties.errors.${key}Indefinite`, HttpStatus.FORBIDDEN);
  }
  const hours = Math.max(1, Math.ceil((until.getTime() - now.getTime()) / HOUR_MS));
  return new AppException(`penalties.errors.${key}`, HttpStatus.FORBIDDEN, { values: { hours } });
}

/**
 * Hesap durumu denetimi (Faz 7e, ADR-0048). Oturum açmış kullanıcının durumu her istekte
 * veritabanından okunur; süresi dolan yaptırım burada kalkar. Askıya alınan ve kapatılan hesap
 * yalnızca `@AllowSuspended()` uçlarını, kısıtlı hesap `@Restrictable()` dışındaki uçları
 * kullanabilir. Personel uçları StaffGuard'a bırakılır; herkese açık uçlarda kullanıcı yoktur.
 */
@Injectable()
export class AccountStandingGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly databases: DatabaseRouter,
    private readonly standing: StandingService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const auth = context.switchToHttp().getRequest<RequestWithAuth>().authUser;
    if (!auth) return true;
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<string | undefined>(STAFF_ROLE, targets)) return true;
    const allowed = this.reflector.getAllAndOverride<boolean | undefined>(ALLOW_SUSPENDED, targets);
    const restrictable = this.reflector.getAllAndOverride<boolean | undefined>(
      RESTRICTABLE,
      targets,
    );
    if (allowed && !restrictable) return true;

    const now = new Date();
    const db = this.databases.db(auth.market);
    const select = { status: true, restrictedUntil: true } as const;
    let user = await db.user.findUnique({ where: { id: auth.userId }, select });
    if (
      (user?.status === 'RESTRICTED' || user?.status === 'SUSPENDED') &&
      user.restrictedUntil &&
      user.restrictedUntil <= now
    ) {
      await this.standing.refresh(auth.market, auth.userId, now);
      user = await db.user.findUnique({ where: { id: auth.userId }, select });
    }
    if (!user) return true;
    const status = user.status;
    if ((status === 'SUSPENDED' || status === 'BANNED') && !allowed) {
      throw standingError(status, user.restrictedUntil, now);
    }
    if (
      restrictable &&
      (status === 'RESTRICTED' || status === 'SUSPENDED' || status === 'BANNED')
    ) {
      throw standingError(status, user.restrictedUntil, now);
    }
    return true;
  }
}
