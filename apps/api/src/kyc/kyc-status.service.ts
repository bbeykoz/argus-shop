import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { DatabaseRouter } from '../infra/database-router.js';

export type KycStep = 'phone' | 'identity' | 'bankAccount' | 'business';

/** Kullanıcının doğrulama durumu ve bir sonraki seviye için eksik adımlar. */
@Injectable()
export class KycStatusService {
  constructor(private readonly databases: DatabaseRouter) {}

  async status(auth: AuthUser) {
    const user = await this.databases.db(auth.market).user.findUnique({
      where: { id: auth.userId },
      select: {
        status: true,
        kycLevel: true,
        phoneVerifiedAt: true,
        identityVerifiedAt: true,
        business: { select: { status: true } },
        identityVerifications: {
          select: { status: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: {
          select: { bankAccounts: { where: { deletedAt: null, verifiedAt: { not: null } } } },
        },
      },
    });
    if (!user || user.status === 'DELETED') {
      throw new AppException('common.errors.unauthorized', HttpStatus.UNAUTHORIZED);
    }
    const lastAttempt = user.identityVerifications[0]?.status;
    const identity = user.identityVerifiedAt
      ? 'verified'
      : lastAttempt === 'PENDING'
        ? 'pending'
        : lastAttempt === 'REJECTED'
          ? 'rejected'
          : 'none';
    const done: Record<KycStep, boolean> = {
      phone: user.phoneVerifiedAt !== null,
      identity: identity === 'verified',
      bankAccount: user._count.bankAccounts > 0,
      business: user.business?.status === 'APPROVED',
    };
    return {
      level: user.kycLevel,
      identity,
      bankAccounts: user._count.bankAccounts,
      business: user.business?.status ?? null,
      missing: (Object.keys(done) as KycStep[]).filter((step) => !done[step]),
    };
  }
}
