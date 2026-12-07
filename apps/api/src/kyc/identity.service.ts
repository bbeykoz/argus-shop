import { getMarketConfig } from '@argus/config';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';
import { ageOn, isValidNationalId, parseEgn } from './identifiers.js';
import { recalculateKycLevel } from './kyc-level.js';
import { IdentityProviders } from './providers.js';

export interface IdentityInput {
  readonly nationalId: string;
  readonly firstName: string;
  readonly lastName: string;
  /** YYYY-MM-DD */
  readonly birthDate: string;
}

const DAY_SECONDS = 86_400;

/**
 * Kimlik doğrulama (KYC seviye 2'nin ilk adımı). Kimlik numarası tüm marketlerde tek hesapta
 * doğrulanabilir. Doğum tarihi saklanmaz; yalnızca yaş sınırı denetlenir (veri minimizasyonu).
 */
@Injectable()
export class IdentityService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly redis: RedisService,
    private readonly providers: IdentityProviders,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async verify(auth: AuthUser, input: IdentityInput, meta: RequestMeta) {
    const { market } = auth;
    const config = getMarketConfig(market);
    const db = this.databases.db(market);
    const user = await db.user.findUnique({ where: { id: auth.userId } });
    if (!user || user.status === 'DELETED') {
      throw new AppException('common.errors.unauthorized', HttpStatus.UNAUTHORIZED);
    }
    if (user.identityVerifiedAt) {
      throw new AppException('kyc.errors.identityAlreadyVerified', HttpStatus.CONFLICT);
    }

    const invalid = () => new AppException('kyc.errors.invalidNationalId', HttpStatus.BAD_REQUEST);
    const birthDate = new Date(`${input.birthDate}T00:00:00Z`);
    if (
      Number.isNaN(birthDate.getTime()) ||
      !isValidNationalId(config.nationalIdType, input.nationalId)
    ) {
      throw invalid();
    }
    // ЕГН doğum tarihini içerir; girilen tarihle aynı olmalı.
    const encoded = config.nationalIdType === 'EGN' ? parseEgn(input.nationalId) : undefined;
    if (encoded && encoded.getTime() !== birthDate.getTime()) throw invalid();
    if (ageOn(birthDate, new Date()) < config.minAge) {
      throw new AppException('kyc.errors.underage', HttpStatus.FORBIDDEN, {
        values: { age: config.minAge },
      });
    }

    await this.countAttempt(user.id);

    const owners = await Promise.all(
      this.databases.marketsStartingWith(market).map((m) =>
        this.databases.db(m).user.findFirst({
          where: {
            nationalIdHash: this.pii.hash(m, 'nationalId', input.nationalId),
            status: { not: 'DELETED' },
          },
          select: { id: true },
        }),
      ),
    );
    if (owners.some((o) => o && o.id !== user.id)) {
      throw new AppException('kyc.errors.identityInUse', HttpStatus.CONFLICT);
    }

    const provider = this.providers.for(market);
    const result = await provider.verify({
      market,
      nationalId: input.nationalId,
      firstName: input.firstName,
      lastName: input.lastName,
      birthDate,
    });
    const status =
      result.status === 'verified'
        ? 'VERIFIED'
        : result.status === 'rejected'
          ? 'REJECTED'
          : 'PENDING';
    const now = new Date();

    await db.$transaction(async (tx) => {
      await tx.identityVerification.create({
        data: {
          userId: user.id,
          provider: provider.name,
          status,
          providerRef: result.providerRef ?? null,
          failureCode: result.reason ?? null,
          decidedAt: status === 'PENDING' ? null : now,
        },
      });
      if (status === 'VERIFIED') {
        await tx.user.update({
          where: { id: user.id },
          data: {
            identityVerifiedAt: now,
            nationalIdHash: this.pii.hash(market, 'nationalId', input.nationalId),
            nationalIdEnc: this.pii.encrypt(market, input.nationalId),
            legalNameEnc: this.pii.encrypt(market, `${input.firstName} ${input.lastName}`),
          },
        });
        await recalculateKycLevel(tx, user.id);
      }
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.identityVerification,
        actorId: user.id,
        targetId: user.id,
        meta,
        metadata: { provider: provider.name, status },
      });
    });

    if (status === 'REJECTED') {
      throw new AppException('kyc.errors.identityRejected', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    return { status: status === 'VERIFIED' ? ('verified' as const) : ('pending' as const) };
  }

  /** Günlük deneme sınırı (sağlayıcı sorgularının kötüye kullanımına karşı). */
  private async countAttempt(userId: string): Promise<void> {
    let attempts: number;
    try {
      const client = await this.redis.ready();
      const key = `kyc:id:${userId}`;
      attempts = await client.incr(key);
      if (attempts === 1) await client.expire(key, DAY_SECONDS);
    } catch {
      throw new AppException('common.errors.unavailable', HttpStatus.SERVICE_UNAVAILABLE);
    }
    if (attempts > this.env.KYC_MAX_IDENTITY_ATTEMPTS_PER_DAY) {
      throw new AppException('kyc.errors.tooManyAttempts', HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}
