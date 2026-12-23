import type { Market } from '@argus/types';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { generateSecret, generateURI, verify } from 'otplib';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { PasswordService } from '../auth/password.service.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { User } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { RedisService } from '../infra/redis.service.js';
import { generateRecoveryCodes, normalizeRecoveryCode } from './recovery-codes.js';

const SETUP_TTL_SECONDS = 600;
/** Saat kaymasına karşı ±1 adım (30 sn) tolerans. */
const EPOCH_TOLERANCE_SECONDS = 30;

export type SecondFactor = 'totp' | 'recovery';

const unavailable = () =>
  new AppException('common.errors.unavailable', HttpStatus.SERVICE_UNAVAILABLE);

/**
 * TOTP (RFC 6238) iki adımlı doğrulama ve yedek kodlar. Sır, marketin anahtarıyla şifreli
 * saklanır. Aynı kod (zaman adımı) ikinci kez kabul edilmez (tekrar oynatma koruması).
 */
@Injectable()
export class TotpService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly redis: RedisService,
    private readonly pii: PiiCrypto,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private async loadUser(auth: AuthUser): Promise<User> {
    const user = await this.databases
      .db(auth.market)
      .user.findUnique({ where: { id: auth.userId } });
    if (!user || user.status === 'DELETED') {
      throw new AppException('common.errors.unauthorized', HttpStatus.UNAUTHORIZED);
    }
    return user;
  }

  private async client() {
    try {
      return await this.redis.ready();
    } catch {
      throw unavailable();
    }
  }

  /** Kurulumu başlatır: sır ve kimlik doğrulayıcı uygulaması için `otpauth://` adresi. */
  async setup(auth: AuthUser) {
    const user = await this.loadUser(auth);
    if (user.totpEnabledAt) {
      throw new AppException('auth.errors.totpAlreadyEnabled', HttpStatus.CONFLICT);
    }
    const secret = generateSecret();
    await (
      await this.client()
    ).set(`totp:setup:${user.id}`, this.pii.encrypt(auth.market, secret), 'EX', SETUP_TTL_SECONDS);
    return {
      secret,
      otpauthUri: generateURI({
        issuer: this.env.TOTP_ISSUER,
        label: this.pii.decrypt(auth.market, user.emailEnc),
        secret,
      }),
      expiresIn: SETUP_TTL_SECONDS,
    };
  }

  /** Uygulamadaki ilk kodla kurulumu onaylar; yedek kodları bir kez gösterilmek üzere döner. */
  async enable(auth: AuthUser, code: string, meta: RequestMeta) {
    const user = await this.loadUser(auth);
    if (user.totpEnabledAt) {
      throw new AppException('auth.errors.totpAlreadyEnabled', HttpStatus.CONFLICT);
    }
    const client = await this.client();
    const pending = await client.get(`totp:setup:${user.id}`);
    if (!pending) throw new AppException('auth.errors.totpSetupMissing', HttpStatus.BAD_REQUEST);
    const secret = this.pii.decrypt(auth.market, pending);
    if (!(await this.checkTotp(user.id, secret, code))) {
      throw new AppException('auth.errors.mfaInvalid', HttpStatus.BAD_REQUEST);
    }

    const recoveryCodes = generateRecoveryCodes();
    await this.databases.db(auth.market).$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { totpSecretEnc: pending, totpEnabledAt: new Date() },
      });
      await tx.recoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.recoveryCode.createMany({
        data: recoveryCodes.map((c) => ({
          userId: user.id,
          codeHash: this.recoveryHash(auth.market, user.id, c),
        })),
      });
      await this.audit.record(tx, auth.market, {
        action: AUDIT_ACTIONS.totpEnabled,
        actorId: user.id,
        targetId: user.id,
        meta,
      });
    });
    await client.del(`totp:setup:${user.id}`);
    return { recoveryCodes };
  }

  /** Kapatmak için hem parola hem ikinci faktör gerekir. */
  async disable(auth: AuthUser, password: string, code: string, meta: RequestMeta) {
    const user = await this.loadUser(auth);
    if (!user.totpEnabledAt) {
      throw new AppException('auth.errors.totpNotEnabled', HttpStatus.CONFLICT);
    }
    if (!(await this.passwords.verify(user.passwordHash, password))) {
      throw new AppException('auth.errors.invalidPassword', HttpStatus.BAD_REQUEST);
    }
    if (!(await this.verifySecondFactor(auth.market, user, code))) {
      throw new AppException('auth.errors.mfaInvalid', HttpStatus.BAD_REQUEST);
    }
    await this.databases.db(auth.market).$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { totpSecretEnc: null, totpEnabledAt: null },
      });
      await tx.recoveryCode.deleteMany({ where: { userId: user.id } });
      await this.audit.record(tx, auth.market, {
        action: AUDIT_ACTIONS.totpDisabled,
        actorId: user.id,
        targetId: user.id,
        meta,
      });
    });
  }

  /** Kullanılmamış yedek kod sayısı (güvenlik sayfası azaldığında uyarır). */
  async remainingRecoveryCodes(auth: AuthUser): Promise<{ remaining: number }> {
    const user = await this.loadUser(auth);
    if (!user.totpEnabledAt) {
      throw new AppException('auth.errors.totpNotEnabled', HttpStatus.CONFLICT);
    }
    const remaining = await this.databases
      .db(auth.market)
      .recoveryCode.count({ where: { userId: user.id, usedAt: null } });
    return { remaining };
  }

  /**
   * Yeni 10 yedek kod üretir, eskilerin hepsi geçersiz olur (T3-2). Parola ve ikinci faktör
   * gerekir; kodlar bir kez gösterilir, veritabanında yalnızca özetleri kalır.
   */
  async regenerateRecoveryCodes(auth: AuthUser, password: string, code: string, meta: RequestMeta) {
    const user = await this.loadUser(auth);
    if (!user.totpEnabledAt) {
      throw new AppException('auth.errors.totpNotEnabled', HttpStatus.CONFLICT);
    }
    if (!(await this.passwords.verify(user.passwordHash, password))) {
      throw new AppException('auth.errors.invalidPassword', HttpStatus.BAD_REQUEST);
    }
    if (!(await this.verifySecondFactor(auth.market, user, code))) {
      throw new AppException('auth.errors.mfaInvalid', HttpStatus.BAD_REQUEST);
    }
    const recoveryCodes = generateRecoveryCodes();
    await this.databases.db(auth.market).$transaction(async (tx) => {
      await tx.recoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.recoveryCode.createMany({
        data: recoveryCodes.map((c) => ({
          userId: user.id,
          codeHash: this.recoveryHash(auth.market, user.id, c),
        })),
      });
      await this.audit.record(tx, auth.market, {
        action: AUDIT_ACTIONS.recoveryCodesRegenerated,
        actorId: user.id,
        targetId: user.id,
        meta,
      });
    });
    return { recoveryCodes };
  }

  /**
   * Girişte ikinci faktör: 6 haneli TOTP kodu veya yedek kod. Doğruysa hangi yöntemin
   * kullanıldığını, değilse `false` döner. Yedek kod tek kullanımlıktır.
   */
  async verifySecondFactor(
    market: Market,
    user: Pick<User, 'id' | 'totpSecretEnc'>,
    input: string,
  ): Promise<SecondFactor | false> {
    if (!user.totpSecretEnc) return false;
    const code = normalizeRecoveryCode(input);
    if (/^\d{6}$/.test(code)) {
      const secret = this.pii.decrypt(market, user.totpSecretEnc);
      return (await this.checkTotp(user.id, secret, code)) ? 'totp' : false;
    }
    if (/^[a-z0-9]{10}$/.test(code)) {
      const { count } = await this.databases.db(market).recoveryCode.updateMany({
        where: {
          userId: user.id,
          codeHash: this.recoveryHash(market, user.id, code),
          usedAt: null,
        },
        data: { usedAt: new Date() },
      });
      return count === 1 ? 'recovery' : false;
    }
    return false;
  }

  private recoveryHash(market: Market, userId: string, code: string): string {
    return this.pii.hash(market, 'recovery', `${userId}:${normalizeRecoveryCode(code)}`);
  }

  /** Kodu doğrular ve zaman adımını kullanılmış işaretler (aynı kod ikinci kez geçmez). */
  private async checkTotp(userId: string, secret: string, token: string): Promise<boolean> {
    const result = await verify({ secret, token, epochTolerance: EPOCH_TOLERANCE_SECONDS });
    if (!result.valid || !('timeStep' in result)) return false;
    const fresh = await (
      await this.client()
    ).set(`totp:used:${userId}:${result.timeStep}`, '1', 'EX', EPOCH_TOLERANCE_SECONDS * 4, 'NX');
    return fresh === 'OK';
  }
}
