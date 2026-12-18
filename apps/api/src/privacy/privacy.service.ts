import { getMarketConfig, localizedUrl } from '@argus/config';
import { formatDate } from '@argus/i18n';
import { encodeId } from '@argus/types';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { PasswordService } from '../auth/password.service.js';
import { SessionRevocationService } from '../auth/session-revocation.service.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, perMarket, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { LegalDocumentType } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { StandingService } from '../penalties/standing.service.js';
import { MailService } from '../mail/mail.service.js';
import { renderEmail } from '../mail/templates.js';
import { TotpService } from '../mfa/totp.service.js';
import { recordConsents } from './consents.js';
import { currentVersion } from '../legal/legal-documents.js';
import { PrivacyJobs } from './privacy-jobs.service.js';
import { PrivacyQueue } from './privacy.queue.js';

const DAY_MS = 86_400_000;
const DOCUMENT_TYPES: readonly LegalDocumentType[] = [
  'TERMS',
  'PRIVACY_NOTICE',
  'MARKETING_CONSENT',
];

export interface DeletionInput {
  readonly password: string;
  /** İki adımlı doğrulama açıksa TOTP veya yedek kod. */
  readonly code?: string | undefined;
}

const unauthorized = () => new AppException('common.errors.unauthorized', HttpStatus.UNAUTHORIZED);

/**
 * KVKK / GDPR hakları: rızaların görülmesi ve geri alınması, verilerin indirilmesi, hesabın
 * silinmesi (bekleme süresi market yapılandırmasında; süre içinde iptal edilebilir).
 */
@Injectable()
export class PrivacyService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly passwords: PasswordService,
    private readonly totp: TotpService,
    private readonly revocations: SessionRevocationService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly queue: PrivacyQueue,
    private readonly jobs: PrivacyJobs,
    private readonly standing: StandingService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** Her yasal metin için son karar ve güncel sürüm. */
  async consents(auth: AuthUser) {
    const rows = await this.databases.db(auth.market).consent.findMany({
      where: { userId: auth.userId },
      include: { document: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const db = this.databases.db(auth.market);
    const seeded = getMarketConfig(auth.market).legalDocuments;
    return Promise.all(
      DOCUMENT_TYPES.map(async (type) => {
        const latest = rows.find((row) => row.document.type === type);
        const current = await currentVersion(db, type);
        return {
          type,
          granted: latest?.granted ?? false,
          version: latest?.document.version ?? null,
          currentVersion: current?.version ?? seeded[type],
          decidedAt: latest?.createdAt.toISOString() ?? null,
        };
      }),
    );
  }

  /** Pazarlama izni verme / geri alma (her değişiklik yeni kayıt). */
  async setMarketingConsent(auth: AuthUser, granted: boolean, meta: RequestMeta) {
    const user = await this.user(auth);
    const db = this.databases.db(auth.market);
    await db.$transaction(async (tx) => {
      await recordConsents(
        tx,
        {
          market: auth.market,
          userId: user.id,
          locale: user.locale,
          ipHash: this.pii.hash(auth.market, 'ip', meta.ip),
          userAgent: meta.userAgent ?? null,
        },
        [{ type: 'MARKETING_CONSENT', granted }],
      );
      await this.audit.record(tx, auth.market, {
        action: AUDIT_ACTIONS.consentChanged,
        actorId: user.id,
        targetId: user.id,
        meta,
        metadata: { type: 'MARKETING_CONSENT', granted },
      });
    });
    return this.consents(auth);
  }

  async dataRequests(auth: AuthUser) {
    const rows = await this.databases.db(auth.market).dataRequest.findMany({
      where: { userId: auth.userId },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    return rows.map((row) => ({
      id: encodeId(auth.market, row.id),
      type: row.type,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      completedAt: row.completedAt?.toISOString() ?? null,
      expiresAt: row.expiresAt?.toISOString() ?? null,
    }));
  }

  /** Veri indirme talebi. Dosya arka planda hazırlanır, bağlantı e-postayla gelir. Günde bir. */
  async requestExport(auth: AuthUser, meta: RequestMeta) {
    const user = await this.user(auth);
    const db = this.databases.db(auth.market);
    const recent = await db.dataRequest.findFirst({
      where: {
        userId: user.id,
        type: 'EXPORT',
        status: { in: ['PENDING', 'COMPLETED'] },
        createdAt: { gte: new Date(Date.now() - DAY_MS) },
      },
    });
    if (recent)
      throw new AppException('profile.errors.exportTooSoon', HttpStatus.TOO_MANY_REQUESTS);

    const request = await db.$transaction(async (tx) => {
      const created = await tx.dataRequest.create({ data: { userId: user.id, type: 'EXPORT' } });
      await this.audit.record(tx, auth.market, {
        action: AUDIT_ACTIONS.dataExportRequested,
        actorId: user.id,
        targetId: user.id,
        meta,
      });
      return created;
    });
    await this.queue.enqueueExport(auth.market, request.id);
    return { id: encodeId(auth.market, request.id), status: request.status };
  }

  /** Hesap silme talebi: hesap gizlenir, oturumlar kapanır, bekleme süresi sonunda anonimleşir. */
  async requestDeletion(auth: AuthUser, input: DeletionInput, meta: RequestMeta) {
    const { market } = auth;
    const user = await this.user(auth);
    if (user.status === 'PENDING_DELETION') {
      throw new AppException('profile.errors.deletionPending', HttpStatus.CONFLICT);
    }
    if (!(await this.passwords.verify(user.passwordHash, input.password))) {
      throw new AppException('profile.errors.invalidPassword', HttpStatus.FORBIDDEN);
    }
    if (user.totpEnabledAt) {
      if (!input.code) {
        throw new AppException('profile.errors.secondFactorRequired', HttpStatus.FORBIDDEN);
      }
      if (!(await this.totp.verifySecondFactor(market, user, input.code))) {
        throw new AppException('profile.errors.invalidSecondFactor', HttpStatus.FORBIDDEN);
      }
    }

    const config = getMarketConfig(market);
    const now = new Date();
    const scheduledFor = new Date(now.getTime() + config.accountDeletionGraceDays * DAY_MS);
    const db = this.databases.db(market);
    const sessions = await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          status: 'PENDING_DELETION',
          deletionRequestedAt: now,
          deletionScheduledFor: scheduledFor,
        },
      });
      await tx.dataRequest.create({ data: { userId: user.id, type: 'DELETION' } });
      const active = await tx.session.findMany({
        where: { userId: user.id, revokedAt: null },
        select: { id: true },
      });
      await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: now, revokeReason: 'account_deletion' },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.deletionRequested,
        actorId: user.id,
        targetId: user.id,
        meta,
        metadata: { graceDays: config.accountDeletionGraceDays },
      });
      return active.map((s) => s.id);
    });
    await this.revocations.revoke(sessions);

    if (config.accountDeletionGraceDays === 0) {
      await this.jobs.anonymize(market, user.id, now);
      return { status: 'deleted' as const, scheduledFor: scheduledFor.toISOString() };
    }
    this.mail.sendInBackground({
      to: this.pii.decrypt(market, user.emailEnc),
      ...renderEmail(user.locale, 'accountDeletionScheduled', {
        name: user.profile?.displayName ?? '',
        actionUrl: localizedUrl(perMarket(this.env, 'APP_BASE_URL', market), user.locale, 'login'),
        values: { date: formatDate(scheduledFor, user.locale, config.timeZone) },
      }),
    });
    return { status: 'scheduled' as const, scheduledFor: scheduledFor.toISOString() };
  }

  async cancelDeletion(auth: AuthUser, meta: RequestMeta): Promise<void> {
    const user = await this.user(auth);
    if (user.status !== 'PENDING_DELETION') {
      throw new AppException('profile.errors.notPendingDeletion', HttpStatus.CONFLICT);
    }
    const db = this.databases.db(auth.market);
    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { status: 'ACTIVE', deletionRequestedAt: null, deletionScheduledFor: null },
      });
      await tx.dataRequest.updateMany({
        where: { userId: user.id, type: 'DELETION', status: 'PENDING' },
        data: { status: 'CANCELLED', completedAt: new Date() },
      });
      // Silme sürecinde yaptırım kalkmaz: durum etkin yaptırımlardan yeniden hesaplanır.
      await this.standing.recompute(tx, auth.market, user.id);
      await this.audit.record(tx, auth.market, {
        action: AUDIT_ACTIONS.deletionCancelled,
        actorId: user.id,
        targetId: user.id,
        meta,
      });
    });
    this.mail.sendInBackground({
      to: this.pii.decrypt(auth.market, user.emailEnc),
      ...renderEmail(user.locale, 'accountDeletionCancelled', {
        name: user.profile?.displayName ?? '',
      }),
    });
  }

  private async user(auth: AuthUser) {
    const user = await this.databases.db(auth.market).user.findUnique({
      where: { id: auth.userId },
      include: { profile: true },
    });
    if (!user || user.status === 'DELETED') throw unauthorized();
    return user;
  }
}
