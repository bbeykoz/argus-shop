import { getMarketConfig } from '@argus/config';
import { createTranslator } from '@argus/i18n';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { SmsProvider } from '../sms/sms.provider.js';
import { normalizeMobile } from './phone-number.js';
import { PhoneOtpService } from './phone-otp.service.js';

const phoneInUse = () => new AppException('auth.errors.phoneInUse', HttpStatus.CONFLICT);

/**
 * Telefon doğrulama (Faz 1b). Numara, sahipliği SMS koduyla kanıtlanınca hesaba yazılır ve
 * KYC seviyesi en az 1 olur. Numaranın başka hesapta kayıtlı olduğu yalnızca kod doğrulandıktan
 * sonra söylenir; böylece numaraların kayıtlı olup olmadığı yoklanamaz.
 */
@Injectable()
export class PhoneService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly otp: PhoneOtpService,
    private readonly sms: SmsProvider,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private async user(auth: AuthUser) {
    const user = await this.databases
      .db(auth.market)
      .user.findUnique({ where: { id: auth.userId } });
    if (!user || user.status === 'DELETED') {
      throw new AppException('common.errors.unauthorized', HttpStatus.UNAUTHORIZED);
    }
    return user;
  }

  async sendCode(auth: AuthUser, rawPhone: string, meta: RequestMeta) {
    const user = await this.user(auth);
    const phone = normalizeMobile(rawPhone, getMarketConfig(auth.market).phoneRegion);
    if (!phone) throw new AppException('auth.errors.invalidPhone', HttpStatus.BAD_REQUEST);

    const code = await this.otp.issue(auth.market, user.id, phone);
    const minutes = Math.ceil(this.env.OTP_TTL_SECONDS / 60);
    await this.sms.send(phone, createTranslator(user.locale)('sms.otp', { code, minutes }));
    await this.audit.record(this.databases.db(auth.market), auth.market, {
      action: AUDIT_ACTIONS.phoneCodeSent,
      actorId: user.id,
      targetId: user.id,
      meta,
    });
    return {
      status: 'accepted' as const,
      expiresIn: this.env.OTP_TTL_SECONDS,
      resendIn: this.env.OTP_RESEND_SECONDS,
    };
  }

  async confirm(auth: AuthUser, code: string, meta: RequestMeta): Promise<void> {
    const user = await this.user(auth);
    const phone = await this.otp.verify(auth.market, user.id, code);

    // Tüm marketlerde benzersiz: her veritabanı kendi anahtarıyla aranır (ADR-0005).
    const owners = await Promise.all(
      this.databases.marketsStartingWith(auth.market).map((market) =>
        this.databases
          .db(market)
          .user.findFirst({
            where: { phoneHash: this.pii.hash(market, 'phone', phone), status: { not: 'DELETED' } },
            select: { id: true },
          })
          .then((owner) =>
            owner && !(market === auth.market && owner.id === user.id) ? owner : null,
          ),
      ),
    );
    if (owners.some(Boolean)) throw phoneInUse();

    const db = this.databases.db(auth.market);
    try {
      await db.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: user.id },
          data: {
            phoneHash: this.pii.hash(auth.market, 'phone', phone),
            phoneEnc: this.pii.encrypt(auth.market, phone),
            phoneVerifiedAt: new Date(),
            kycLevel: Math.max(user.kycLevel, 1),
          },
        });
        await this.audit.record(tx, auth.market, {
          action: AUDIT_ACTIONS.phoneVerified,
          actorId: user.id,
          targetId: user.id,
          meta,
        });
      });
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code === 'P2002') throw phoneInUse();
      throw error;
    }
  }
}
