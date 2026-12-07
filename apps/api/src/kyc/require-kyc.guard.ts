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

export const KYC_LEVEL = 'argus:kycLevel';

/** Uç için asgari KYC seviyesi. Seviye her istekte veritabanından okunur (token'da taşınmaz). */
export const RequireKycLevel = (level: 1 | 2 | 3) => SetMetadata(KYC_LEVEL, level);

@Injectable()
export class RequireKycGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly databases: DatabaseRouter,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<number | undefined>(KYC_LEVEL, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required) return true;
    const auth = context.switchToHttp().getRequest<RequestWithAuth>().authUser;
    if (!auth) return false;
    const user = await this.databases.db(auth.market).user.findUnique({
      where: { id: auth.userId },
      select: { kycLevel: true, status: true },
    });
    if (user?.status === 'PENDING_DELETION') {
      throw new AppException('profile.errors.deletionPending', HttpStatus.FORBIDDEN);
    }
    if (!user || user.kycLevel < required) {
      throw new AppException('kyc.errors.levelRequired', HttpStatus.FORBIDDEN, {
        values: { level: required },
      });
    }
    return true;
  }
}
