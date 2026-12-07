import { encodeId } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { DatabaseRouter } from '../infra/database-router.js';

@Injectable()
export class UsersService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
  ) {}

  /** Oturum sahibinin kendi hesabı. Kişisel veri yalnızca sahibine çözülür. */
  async me(auth: AuthUser) {
    const user = await this.databases.db(auth.market).user.findUnique({
      where: { id: auth.userId },
      include: { profile: true },
    });
    if (!user || user.status === 'DELETED') {
      throw new AppException('common.errors.unauthorized', HttpStatus.UNAUTHORIZED);
    }
    return {
      id: encodeId(auth.market, user.id),
      market: user.market,
      locale: user.locale,
      email: this.pii.decrypt(auth.market, user.emailEnc),
      emailVerified: user.emailVerifiedAt !== null,
      phone: user.phoneEnc ? this.pii.decrypt(auth.market, user.phoneEnc) : null,
      phoneVerified: user.phoneVerifiedAt !== null,
      twoFactorEnabled: user.totpEnabledAt !== null,
      type: user.type,
      kycLevel: user.kycLevel,
      status: user.status,
      displayName: user.profile?.displayName ?? null,
      createdAt: user.createdAt,
    };
  }
}
