import { getMarketConfig, localizedUrl, type LocalizedPage } from '@argus/config';
import { formatDate, formatDateTime } from '@argus/i18n';
import { decodeId, deviceLabel, encodeId, type Locale, type Market } from '@argus/types';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, perMarket, type Env } from '../config/env.js';
import type { RequestContext } from '../context/request-context.js';
import { normalizeEmail } from '../crypto/normalize.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { Profile, User, UserStatus } from '../generated/prisma/client.js';
import { recordInvite } from '../invites/invite-record.js';
import { DatabaseRouter, type Database } from '../infra/database-router.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { MailService } from '../mail/mail.service.js';
import { recordConsents } from '../privacy/consents.js';
import { renderEmail, type EmailInput, type EmailTemplate } from '../mail/templates.js';
import { TotpService, type SecondFactor } from '../mfa/totp.service.js';
import { AUDIT_ACTIONS, type AuthUser, type TokenPair } from './auth.types.js';
import { LoginAlertService } from './login-alert.service.js';
import { LoginGuardService } from './login-guard.service.js';
import { MfaChallengeService } from './mfa-challenge.service.js';
import { PasswordService } from './password.service.js';
import { SessionRevocationService } from './session-revocation.service.js';
import { TokenService } from './token.service.js';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export interface RegisterInput {
  readonly email: string;
  readonly password: string;
  readonly displayName: string;
  readonly locale?: Locale | undefined;
  /** Ticari elektronik ileti / pazarlama izni (isteğe bağlı, varsayılan kapalı). */
  readonly marketingOptIn?: boolean | undefined;
  /** Davet bağlantısındaki kod (ADR-0120). */
  readonly inviteCode?: string | undefined;
}

/** Yeni hesabın kaydı: parola ile (e-posta doğrulaması bekler) veya sosyal girişle. */
export interface AccountInput {
  readonly email: string;
  readonly displayName: string;
  readonly locale: Locale;
  /** Sosyal girişle açılan hesapta boş: parola ile girilemez, "Şifremi unuttum" ile belirlenir. */
  readonly passwordHash: string;
  readonly marketingOptIn?: boolean | undefined;
  readonly inviteCode?: string | undefined;
  readonly emailVerifiedAt?: Date;
  readonly verification?: { readonly hash: string; readonly expiresAt: Date };
  readonly social?: { readonly provider: string; readonly subjectHash: string };
}

export interface LoginInput {
  readonly email: string;
  readonly password: string;
  readonly deviceName?: string | undefined;
}

export interface LoginResult extends TokenPair {
  readonly user: { readonly id: string; readonly market: Market; readonly locale: Locale };
}

/** Parola doğru, iki adımlı doğrulama açık: istemci `POST /v1/auth/login/mfa` çağırır. */
export interface MfaRequired {
  readonly mfaRequired: true;
  readonly mfaToken: string;
  readonly methods: readonly SecondFactor[];
  /** saniye */
  readonly expiresIn: number;
}

export interface SessionView {
  readonly id: string;
  readonly deviceName: string | null;
  readonly userAgent: string | null;
  readonly createdAt: Date;
  readonly lastUsedAt: Date;
  readonly current: boolean;
}

/** Oturumu açan ilk adım; ikinci adım sayılmaz (personel uçları ikinci adım ister). */
type FirstFactor = 'password' | 'social';

type UserWithProfile = User & { profile: Profile | null };

/** Giriş yapabilen durumlar; ne yapabileceğini hesap durumu guard'ı belirler (ADR-0048). */
function canSignIn(status: UserStatus): boolean {
  // Silme bekleyen hesap giriş yapabilir: talebini iptal edebilmesi için (Faz 1d).
  // Askıya alınan ve kapatılan hesap sınırlı girer (siparişler, itiraz, cüzdan; ADR-0048).
  return (
    status === 'ACTIVE' ||
    status === 'RESTRICTED' ||
    status === 'SUSPENDED' ||
    status === 'BANNED' ||
    status === 'PENDING_DELETION'
  );
}

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 'P2002';
}

const invalidCredentials = () =>
  new AppException('auth.errors.invalidCredentials', HttpStatus.UNAUTHORIZED);
const invalidSession = () =>
  new AppException('auth.errors.invalidSession', HttpStatus.UNAUTHORIZED);
const invalidLink = () => new AppException('auth.errors.invalidLink', HttpStatus.BAD_REQUEST);

/**
 * Kayıt, giriş, oturum ve şifre sıfırlama (Faz 1a). Kurallar:
 * - Hesap var mı bilgisi sızmaz: kayıt, doğrulama tekrarı ve şifre sıfırlama her zaman aynı
 *   yanıtı verir; giriş hatası tek mesajdır ve kullanıcı yokken de parola özeti hesaplanır.
 * - Kullanıcı verisi kayıt olduğu marketin veritabanındadır; giriş her iki veritabanına bakar
 *   (ADR-0005).
 * - Yenileme tokenı her kullanımda döner; kullanılmış bir token tekrar gelirse oturum iptal
 *   edilir (çalınmış token tespiti).
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly loginGuard: LoginGuardService,
    private readonly revocations: SessionRevocationService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly mfaChallenges: MfaChallengeService,
    private readonly totp: TotpService,
    private readonly loginAlert: LoginAlertService,
    @Inject(ENV) private readonly env: Env,
    private readonly notifications: NotificationsService,
  ) {}

  // --- Kayıt ve e-posta doğrulama -------------------------------------------------------

  async register(input: RegisterInput, ctx: RequestContext, meta: RequestMeta): Promise<void> {
    const email = normalizeEmail(input.email);
    const existing = await this.findUserByEmail(email, ctx.market);
    if (existing) {
      // Yeni kayıtla aynı süreyi harca; hesap sahibine bilgi e-postası gönder.
      await this.passwords.hash(input.password);
      const { market, user } = existing;
      await this.audit.record(this.databases.db(market), market, {
        action: AUDIT_ACTIONS.registerExisting,
        targetId: user.id,
        meta,
      });
      this.sendEmail(user.locale, email, 'accountExists', {
        name: user.profile?.displayName ?? '',
        actionUrl: this.siteUrl(market, user.locale, 'forgotPassword'),
      });
      return;
    }

    const market = ctx.market;
    const locale = input.locale ?? ctx.locale;
    const passwordHash = await this.passwords.hash(input.password);
    const verification = this.tokens.newOpaqueToken(market);
    const user = await this.createAccount(
      market,
      {
        email,
        displayName: input.displayName,
        locale,
        passwordHash,
        marketingOptIn: input.marketingOptIn,
        inviteCode: input.inviteCode,
        verification: {
          hash: verification.hash,
          expiresAt: new Date(Date.now() + this.env.EMAIL_VERIFY_TTL_HOURS * HOUR_MS),
        },
      },
      meta,
    );
    // Aynı e-postayla eşzamanlı kayıt: diğer istek kazandı, yanıt aynı kalır.
    if (!user) return;
    this.sendVerification(market, locale, email, input.displayName, verification.token);
  }

  /**
   * Hesabı, rıza kayıtlarını ve daveti tek işlemde oluşturur. Aynı e-posta (veya sosyal hesap)
   * eşzamanlı kaydedildiyse `undefined`.
   */
  async createAccount(
    market: Market,
    input: AccountInput,
    meta: RequestMeta,
  ): Promise<User | undefined> {
    const { verification, social } = input;
    try {
      return await this.databases.db(market).$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            market,
            locale: input.locale,
            emailHash: this.pii.hash(market, 'email', input.email),
            emailEnc: this.pii.encrypt(market, input.email),
            passwordHash: input.passwordHash,
            ...(input.emailVerifiedAt ? { emailVerifiedAt: input.emailVerifiedAt } : {}),
            profile: { create: { displayName: input.displayName } },
            ...(verification
              ? {
                  oneTimeTokens: {
                    create: {
                      purpose: 'EMAIL_VERIFY',
                      tokenHash: verification.hash,
                      expiresAt: verification.expiresAt,
                    },
                  },
                }
              : {}),
            ...(social ? { socialAccounts: { create: social } } : {}),
          },
        });
        // Kullanım koşulları onayı ve aydınlatma metninin okunduğu, sürümüyle kaydedilir.
        await recordConsents(
          tx,
          {
            market,
            userId: user.id,
            locale: input.locale,
            ipHash: this.pii.hash(market, 'ip', meta.ip),
            userAgent: meta.userAgent ?? null,
          },
          [
            { type: 'TERMS', granted: true },
            { type: 'PRIVACY_NOTICE', granted: true },
            ...(input.marketingOptIn
              ? [{ type: 'MARKETING_CONSENT' as const, granted: true }]
              : []),
          ],
        );
        await recordInvite(tx, market, user.id, input.inviteCode);
        await this.audit.record(tx, market, {
          action: AUDIT_ACTIONS.register,
          actorId: user.id,
          targetId: user.id,
          meta,
          ...(social ? { metadata: { provider: social.provider } } : {}),
        });
        return user;
      });
    } catch (error) {
      if (isUniqueViolation(error)) return undefined;
      throw error;
    }
  }

  async verifyEmail(token: string, meta: RequestMeta): Promise<void> {
    const parsed = this.tokens.parseOpaqueToken(token);
    if (!parsed) throw invalidLink();
    const { market, hash } = parsed;
    const now = new Date();
    await this.databases.db(market).$transaction(async (tx) => {
      const record = await tx.oneTimeToken.findUnique({ where: { tokenHash: hash } });
      if (
        !record ||
        record.purpose !== 'EMAIL_VERIFY' ||
        record.usedAt ||
        record.expiresAt <= now
      ) {
        throw invalidLink();
      }
      const { count } = await tx.oneTimeToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: now },
      });
      if (count !== 1) throw invalidLink();
      await tx.user.updateMany({
        where: { id: record.userId, emailVerifiedAt: null },
        data: { emailVerifiedAt: now },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.emailVerified,
        actorId: record.userId,
        targetId: record.userId,
        meta,
      });
    });
  }

  async resendVerification(rawEmail: string, ctx: RequestContext): Promise<void> {
    const email = normalizeEmail(rawEmail);
    const found = await this.findUserByEmail(email, ctx.market);
    if (!found || found.user.emailVerifiedAt || !canSignIn(found.user.status)) return;
    const { market, user } = found;
    const verification = this.tokens.newOpaqueToken(market);
    await this.databases.db(market).$transaction([
      this.databases.db(market).oneTimeToken.updateMany({
        where: { userId: user.id, purpose: 'EMAIL_VERIFY', usedAt: null },
        data: { usedAt: new Date() },
      }),
      this.databases.db(market).oneTimeToken.create({
        data: {
          userId: user.id,
          purpose: 'EMAIL_VERIFY',
          tokenHash: verification.hash,
          expiresAt: new Date(Date.now() + this.env.EMAIL_VERIFY_TTL_HOURS * HOUR_MS),
        },
      }),
    ]);
    this.sendVerification(
      market,
      user.locale,
      email,
      user.profile?.displayName ?? '',
      verification.token,
    );
  }

  // --- Giriş ve oturumlar ---------------------------------------------------------------

  async login(
    input: LoginInput,
    ctx: RequestContext,
    meta: RequestMeta,
  ): Promise<LoginResult | MfaRequired> {
    const { market, user } = await this.authenticate(input, ctx, meta, true);
    return this.finishFirstStep(market, user, meta, input.deviceName, 'password');
  }

  /**
   * E-posta ve parolayı kaba kuvvet kilidiyle denetler; hesabı ve marketini döner. Sosyal hesap
   * bağlanırken e-postanın sahipliğini sağlayıcı kanıtlar, orada doğrulama şartı aranmaz.
   */
  async authenticate(
    input: Pick<LoginInput, 'email' | 'password'>,
    ctx: RequestContext,
    meta: RequestMeta,
    requireVerified = false,
  ): Promise<{ market: Market; user: UserWithProfile }> {
    await this.loginGuard.assertAllowed(input.email, meta.ip);
    const found = await this.findUserByEmail(normalizeEmail(input.email), ctx.market);
    const valid = found
      ? await this.passwords.verify(found.user.passwordHash, input.password)
      : await this.passwords.verifyDummy(input.password);

    if (!found || !valid) {
      const lockedNow = await this.loginGuard.recordFailure(input.email, meta.ip);
      if (found) {
        await this.audit.record(this.databases.db(found.market), found.market, {
          action: lockedNow ? AUDIT_ACTIONS.loginBlocked : AUDIT_ACTIONS.loginFailed,
          targetId: found.user.id,
          meta,
        });
      }
      throw invalidCredentials();
    }

    // Parola doğru: bundan sonraki hatalar hesap bilgisini sızdırmaz.
    const { market, user } = found;
    if (!canSignIn(user.status)) {
      throw new AppException('auth.errors.accountSuspended', HttpStatus.FORBIDDEN);
    }
    if (requireVerified && !user.emailVerifiedAt) {
      throw new AppException('auth.errors.emailNotVerified', HttpStatus.FORBIDDEN);
    }
    await this.loginGuard.recordSuccess(input.email, meta.ip);

    if (this.passwords.needsRehash(user.passwordHash)) {
      await this.databases.db(market).user.update({
        where: { id: user.id },
        data: { passwordHash: await this.passwords.hash(input.password) },
      });
    }
    return { market, user };
  }

  /** Kimliği sosyal sağlayıcıyla kanıtlanmış kullanıcının girişi; ikinci adım yine istenir. */
  async externalLogin(
    market: Market,
    user: User,
    meta: RequestMeta,
    deviceName: string | undefined,
  ): Promise<LoginResult | MfaRequired> {
    if (!canSignIn(user.status)) {
      throw new AppException('auth.errors.accountSuspended', HttpStatus.FORBIDDEN);
    }
    return this.finishFirstStep(market, user, meta, deviceName, 'social');
  }

  private async finishFirstStep(
    market: Market,
    user: User,
    meta: RequestMeta,
    deviceName: string | undefined,
    method: FirstFactor,
  ): Promise<LoginResult | MfaRequired> {
    if (user.totpEnabledAt) {
      return {
        mfaRequired: true,
        mfaToken: await this.mfaChallenges.create(market, user.id, deviceName),
        methods: ['totp', 'recovery'],
        expiresIn: this.env.MFA_CHALLENGE_TTL_SECONDS,
      };
    }
    return this.completeLogin(market, user, meta, deviceName, method);
  }

  /** İkinci adım: TOTP veya yedek kod. Deneme hakkı bitince yeniden giriş gerekir. */
  async completeMfa(mfaToken: string, code: string, meta: RequestMeta): Promise<LoginResult> {
    const expired = () => new AppException('auth.errors.mfaExpired', HttpStatus.UNAUTHORIZED);
    const challenge = await this.mfaChallenges.attempt(mfaToken);
    if (!challenge) throw expired();
    const { market } = challenge;
    const db = this.databases.db(market);
    const user = await db.user.findUnique({ where: { id: challenge.userId } });
    if (!user || !canSignIn(user.status) || !user.totpEnabledAt) throw expired();

    const method = await this.totp.verifySecondFactor(market, user, code);
    if (!method) {
      await this.audit.record(db, market, {
        action: AUDIT_ACTIONS.mfaFailed,
        targetId: user.id,
        meta,
      });
      throw new AppException('auth.errors.mfaInvalid', HttpStatus.UNAUTHORIZED);
    }
    await this.mfaChallenges.finish(mfaToken);
    if (method === 'recovery') {
      await this.audit.record(db, market, {
        action: AUDIT_ACTIONS.recoveryCodeUsed,
        actorId: user.id,
        targetId: user.id,
        meta,
      });
    }
    return this.completeLogin(market, user, meta, challenge.deviceName, method);
  }

  private async completeLogin(
    market: Market,
    user: User,
    meta: RequestMeta,
    deviceName: string | undefined,
    method: FirstFactor | SecondFactor,
  ): Promise<LoginResult> {
    const db = this.databases.db(market);
    const newDevice = await this.loginAlert.isNewDevice(db, market, user.id, meta);
    const pair = await this.createSession(
      db,
      market,
      user.id,
      meta,
      deviceName,
      method === 'totp' || method === 'recovery',
    );
    await this.audit.record(db, market, {
      action: AUDIT_ACTIONS.login,
      actorId: user.id,
      targetId: user.id,
      meta,
      metadata: { method, newDevice },
    });
    if (newDevice) {
      const now = new Date();
      const device = deviceLabel(meta.userAgent) ?? (meta.userAgent ?? '—').slice(0, 120);
      this.sendEmail(user.locale, this.pii.decrypt(market, user.emailEnc), 'newSignIn', {
        name: '',
        actionUrl: this.siteUrl(market, user.locale, 'forgotPassword'),
        values: {
          date: formatDateTime(now, user.locale, getMarketConfig(market).timeZone),
          device,
        },
      });
      await this.notifications.notifySafely(
        { market, userId: user.id },
        { type: 'newSignIn', data: { device }, now },
      );
    }
    return {
      ...pair,
      user: { id: encodeId(market, user.id), market, locale: user.locale },
    };
  }

  async refresh(token: string, meta: RequestMeta): Promise<TokenPair> {
    const parsed = this.tokens.parseOpaqueToken(token);
    if (!parsed) throw invalidSession();
    const { market, hash } = parsed;
    const db = this.databases.db(market);
    const now = new Date();
    const record = await db.refreshToken.findUnique({
      where: { tokenHash: hash },
      include: { session: { include: { user: { select: { status: true } } } } },
    });
    if (!record) throw invalidSession();
    const { session } = record;

    if (record.usedAt) {
      await this.revokeForReuse(db, market, session.id, session.userId, meta);
      throw invalidSession();
    }
    if (session.revokedAt || session.expiresAt <= now || record.expiresAt <= now) {
      throw invalidSession();
    }
    if (!canSignIn(session.user.status)) {
      await this.revokeSessions(db, [session.id], 'account_status');
      throw invalidSession();
    }

    const next = this.tokens.newOpaqueToken(market);
    const expiresAt = new Date(now.getTime() + this.env.REFRESH_TOKEN_TTL_DAYS * DAY_MS);
    const rotated = await db.$transaction(async (tx) => {
      const { count } = await tx.refreshToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: now },
      });
      if (count !== 1) return false;
      await tx.refreshToken.create({
        data: { sessionId: session.id, tokenHash: next.hash, expiresAt },
      });
      await tx.session.update({
        where: { id: session.id },
        data: { lastUsedAt: now, expiresAt },
      });
      return true;
    });
    if (!rotated) {
      // Aynı token eşzamanlı iki kez kullanıldı.
      await this.revokeForReuse(db, market, session.id, session.userId, meta);
      throw invalidSession();
    }
    return this.tokenPair(market, session.userId, session.id, next.token, expiresAt);
  }

  async logout(auth: AuthUser, meta: RequestMeta): Promise<void> {
    const db = this.databases.db(auth.market);
    await this.revokeSessions(db, [auth.sessionId], 'manual');
    await this.audit.record(db, auth.market, {
      action: AUDIT_ACTIONS.logout,
      actorId: auth.userId,
      targetId: auth.sessionId,
      meta,
    });
  }

  async logoutAll(auth: AuthUser, meta: RequestMeta): Promise<void> {
    const db = this.databases.db(auth.market);
    const sessions = await db.session.findMany({
      where: { userId: auth.userId, revokedAt: null },
      select: { id: true },
    });
    await this.revokeSessions(
      db,
      sessions.map((s) => s.id),
      'logout_all',
    );
    await this.audit.record(db, auth.market, {
      action: AUDIT_ACTIONS.logoutAll,
      actorId: auth.userId,
      targetId: auth.userId,
      meta,
      metadata: { sessions: sessions.length },
    });
  }

  async listSessions(auth: AuthUser): Promise<SessionView[]> {
    const sessions = await this.databases.db(auth.market).session.findMany({
      where: { userId: auth.userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
    });
    return sessions.map((s) => ({
      id: encodeId(auth.market, s.id),
      deviceName: s.deviceName,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      lastUsedAt: s.lastUsedAt,
      current: s.id === auth.sessionId,
    }));
  }

  async revokeSession(auth: AuthUser, sessionPublicId: string, meta: RequestMeta): Promise<void> {
    const decoded = decodeId(sessionPublicId);
    const notFound = () => new AppException('auth.errors.sessionNotFound', HttpStatus.NOT_FOUND);
    if (!decoded || decoded.market !== auth.market) throw notFound();
    const db = this.databases.db(auth.market);
    const session = await db.session.findFirst({
      where: { id: decoded.uuid, userId: auth.userId, revokedAt: null },
      select: { id: true },
    });
    if (!session) throw notFound();
    await this.revokeSessions(db, [session.id], 'manual');
    await this.audit.record(db, auth.market, {
      action: AUDIT_ACTIONS.sessionRevoked,
      actorId: auth.userId,
      targetId: session.id,
      meta,
    });
  }

  // --- Şifre sıfırlama ------------------------------------------------------------------

  async requestPasswordReset(
    rawEmail: string,
    ctx: RequestContext,
    meta: RequestMeta,
  ): Promise<void> {
    const email = normalizeEmail(rawEmail);
    const found = await this.findUserByEmail(email, ctx.market);
    if (!found || !canSignIn(found.user.status)) return;
    const { market, user } = found;
    const db = this.databases.db(market);
    const reset = this.tokens.newOpaqueToken(market);
    await db.$transaction(async (tx) => {
      await tx.oneTimeToken.updateMany({
        where: { userId: user.id, purpose: 'PASSWORD_RESET', usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.oneTimeToken.create({
        data: {
          userId: user.id,
          purpose: 'PASSWORD_RESET',
          tokenHash: reset.hash,
          expiresAt: new Date(Date.now() + this.env.PASSWORD_RESET_TTL_MINUTES * MINUTE_MS),
        },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.passwordResetRequested,
        targetId: user.id,
        meta,
      });
    });
    this.sendEmail(user.locale, email, 'passwordReset', {
      name: user.profile?.displayName ?? '',
      actionUrl: this.siteUrl(market, user.locale, 'resetPassword', reset.token),
      values: { minutes: this.env.PASSWORD_RESET_TTL_MINUTES },
    });
  }

  async resetPassword(token: string, password: string, meta: RequestMeta): Promise<void> {
    const parsed = this.tokens.parseOpaqueToken(token);
    if (!parsed) throw invalidLink();
    const { market, hash } = parsed;
    const db = this.databases.db(market);
    const passwordHash = await this.passwords.hash(password);
    const now = new Date();

    const { user, sessionIds } = await db.$transaction(async (tx) => {
      const record = await tx.oneTimeToken.findUnique({
        where: { tokenHash: hash },
        include: { user: { include: { profile: true } } },
      });
      if (
        !record ||
        record.purpose !== 'PASSWORD_RESET' ||
        record.usedAt ||
        record.expiresAt <= now ||
        !canSignIn(record.user.status)
      ) {
        throw invalidLink();
      }
      const { count } = await tx.oneTimeToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: now },
      });
      if (count !== 1) throw invalidLink();
      // E-postadaki bağlantıyı kullanmak, adresin sahipliğini de kanıtlar.
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash, emailVerifiedAt: record.user.emailVerifiedAt ?? now },
      });
      const sessions = await tx.session.findMany({
        where: { userId: record.userId, revokedAt: null },
        select: { id: true },
      });
      await tx.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: now, revokeReason: 'password_reset' },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.passwordReset,
        actorId: record.userId,
        targetId: record.userId,
        meta,
        metadata: { sessionsRevoked: sessions.length },
      });
      return { user: record.user, sessionIds: sessions.map((s) => s.id) };
    });

    await this.revocations.revoke(sessionIds);
    const email = this.pii.decrypt(market, user.emailEnc);
    await this.loginGuard.clearAccount(email, meta.ip);
    this.sendEmail(user.locale, email, 'passwordChanged', {
      name: user.profile?.displayName ?? '',
      values: { date: formatDate(now, user.locale, getMarketConfig(market).timeZone) },
    });
    await this.notifications.notifySafely(
      { market, userId: user.id },
      { type: 'passwordChanged', data: {}, now },
    );
  }

  // --- Yardımcılar ----------------------------------------------------------------------

  /**
   * E-postayı tüm marketlerin veritabanında arar (her biri kendi HMAC anahtarıyla). Sorgular
   * paralel; yanıt süresi kullanıcının hangi markette olduğunu ele vermez. İki markette de
   * bulunursa (olmamalı) isteğin marketi önceliklidir.
   */
  async findUserByEmail(
    email: string,
    preferred: Market,
  ): Promise<{ market: Market; user: UserWithProfile } | undefined> {
    const markets = this.databases.marketsStartingWith(preferred);
    const users = await Promise.all(
      markets.map((market) =>
        this.databases.db(market).user.findUnique({
          where: { emailHash: this.pii.hash(market, 'email', email) },
          include: { profile: true },
        }),
      ),
    );
    const index = users.findIndex((u) => u !== null && u.status !== 'DELETED');
    const user = users[index];
    const market = markets[index];
    return user && market ? { market, user } : undefined;
  }

  private async createSession(
    db: Database,
    market: Market,
    userId: string,
    meta: RequestMeta,
    deviceName: string | undefined,
    secondFactor: boolean,
  ): Promise<TokenPair> {
    const refresh = this.tokens.newOpaqueToken(market);
    const expiresAt = new Date(Date.now() + this.env.REFRESH_TOKEN_TTL_DAYS * DAY_MS);
    const session = await db.session.create({
      data: {
        userId,
        deviceName: deviceName ?? null,
        userAgent: meta.userAgent ?? null,
        ipHash: this.pii.hash(market, 'ip', meta.ip),
        deviceHash: meta.deviceId ? this.pii.hash(market, 'device', meta.deviceId) : null,
        // Personel uçları yalnızca ikinci adımla açılmış oturumlarda çalışır (ADR-0010).
        secondFactorAt: secondFactor ? new Date() : null,
        expiresAt,
        refreshTokens: { create: { tokenHash: refresh.hash, expiresAt } },
      },
    });
    return this.tokenPair(market, userId, session.id, refresh.token, expiresAt);
  }

  private async tokenPair(
    market: Market,
    userId: string,
    sessionId: string,
    refreshToken: string,
    refreshExpiresAt: Date,
  ): Promise<TokenPair> {
    return {
      tokenType: 'Bearer',
      accessToken: await this.tokens.signAccess({ userId, market, sessionId }),
      expiresIn: this.tokens.accessTtlSeconds,
      refreshToken,
      refreshTokenExpiresAt: refreshExpiresAt.toISOString(),
    };
  }

  private async revokeSessions(
    db: Database,
    sessionIds: readonly string[],
    reason: string,
  ): Promise<void> {
    if (sessionIds.length === 0) return;
    await db.session.updateMany({
      where: { id: { in: [...sessionIds] }, revokedAt: null },
      data: { revokedAt: new Date(), revokeReason: reason },
    });
    await this.revocations.revoke(sessionIds);
  }

  private async revokeForReuse(
    db: Database,
    market: Market,
    sessionId: string,
    userId: string,
    meta: RequestMeta,
  ): Promise<void> {
    await this.revokeSessions(db, [sessionId], 'token_reuse');
    await this.audit.record(db, market, {
      action: AUDIT_ACTIONS.refreshReuse,
      targetId: userId,
      meta,
      metadata: { sessionId },
    });
  }

  private siteUrl(market: Market, locale: Locale, page: LocalizedPage, token?: string): string {
    return localizedUrl(
      perMarket(this.env, 'APP_BASE_URL', market),
      locale,
      page,
      token ? { token } : undefined,
    );
  }

  private sendVerification(
    market: Market,
    locale: Locale,
    email: string,
    name: string,
    token: string,
  ): void {
    this.sendEmail(locale, email, 'verify', {
      name,
      actionUrl: this.siteUrl(market, locale, 'verifyEmail', token),
      values: { hours: this.env.EMAIL_VERIFY_TTL_HOURS },
    });
  }

  private sendEmail(locale: Locale, to: string, template: EmailTemplate, input: EmailInput): void {
    this.mail.sendInBackground({ to, ...renderEmail(locale, template, input) });
  }
}
