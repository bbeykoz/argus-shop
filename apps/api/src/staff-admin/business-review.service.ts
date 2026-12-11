import { encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { BusinessStatus } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { recalculateKycLevel } from '../kyc/kyc-level.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { StorageService } from '../storage/storage.service.js';

export const BUSINESS_PAGE_SIZE = 50;
/** Belge bağlantısı kısa ömürlü: görevli sayfayı açtığında üretilir. */
const DOCUMENT_URL_TTL = 600;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type BusinessReviewView = 'PENDING' | 'APPROVED' | 'REJECTED';

const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);

/**
 * Kurumsal belge incelemesi (KYC seviye 3, Faz 8a, ADR-0052). Onay seviyeyi yeniden hesaplar
 * (seviye 3 ve kurumsal hesap); ret gerekçesi kullanıcıya gösterilir ve bilgiler yeniden
 * düzenlenip gönderilebilir. Her görüntüleme ve karar denetim kaydına yazılır.
 */
@Injectable()
export class BusinessReviewService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Bekleyenler en eski gönderimden; kararlar en yeniden. */
  async queue(market: Market, status: BusinessReviewView, page: number) {
    const rows = await this.databases.db(market).businessProfile.findMany({
      where: { status },
      orderBy:
        status === 'PENDING'
          ? [{ submittedAt: 'asc' }, { userId: 'asc' }]
          : [{ reviewedAt: 'desc' }, { userId: 'asc' }],
      skip: page * BUSINESS_PAGE_SIZE,
      take: BUSINESS_PAGE_SIZE + 1,
      select: {
        userId: true,
        legalName: true,
        taxIdType: true,
        city: true,
        status: true,
        documentKeys: true,
        submittedAt: true,
        reviewedAt: true,
      },
    });
    return {
      items: rows.slice(0, BUSINESS_PAGE_SIZE).map((b) => ({
        userId: b.userId,
        legalName: b.legalName,
        taxIdType: b.taxIdType,
        city: b.city,
        status: b.status,
        documentCount: b.documentKeys.length,
        submittedAt: b.submittedAt?.toISOString() ?? null,
        reviewedAt: b.reviewedAt?.toISOString() ?? null,
      })),
      hasMore: rows.length > BUSINESS_PAGE_SIZE,
    };
  }

  /**
   * Ayrıntı: belgeyle karşılaştırmak için vergi numarası açık ve doğrulanmış ad gösterilir;
   * belgeler kısa ömürlü imzalı bağlantıyla açılır.
   */
  async detail(market: Market, userId: string, actor: AuthUser, meta: RequestMeta) {
    if (!UUID.test(userId)) throw notFound();
    const db = this.databases.db(market);
    const business = await db.businessProfile.findUnique({
      where: { userId },
      include: {
        user: {
          select: {
            status: true,
            kycLevel: true,
            legalNameEnc: true,
            identityVerifiedAt: true,
            createdAt: true,
            profile: { select: { displayName: true } },
          },
        },
      },
    });
    if (!business || business.status === 'DRAFT') throw notFound();
    const documents = await Promise.all(
      business.documentKeys.map(async (key, index) => ({
        index,
        type: key.slice(key.lastIndexOf('.') + 1),
        url: await this.storage.createDownload(key, DOCUMENT_URL_TTL),
      })),
    );
    await this.audit.record(db, market, {
      action: AUDIT_ACTIONS.businessReviewViewed,
      actorId: actor.userId,
      targetId: userId,
      meta,
      metadata: { actorMarket: actor.market },
    });
    const { user } = business;
    return {
      userId,
      publicId: encodeId(market, userId),
      status: business.status,
      taxIdType: business.taxIdType,
      taxId: this.pii.decrypt(market, business.taxIdEnc),
      legalName: business.legalName,
      taxOffice: business.taxOffice,
      vatNumber: business.vatNumber,
      addressLine: business.addressLine,
      city: business.city,
      district: business.district,
      postalCode: business.postalCode,
      invoiceEmail: business.invoiceEmail,
      submittedAt: business.submittedAt?.toISOString() ?? null,
      reviewedAt: business.reviewedAt?.toISOString() ?? null,
      reviewNote: business.reviewNote,
      documents,
      owner: {
        displayName: user.profile?.displayName ?? null,
        verifiedName: user.legalNameEnc ? this.pii.decrypt(market, user.legalNameEnc) : null,
        identityVerified: user.identityVerifiedAt !== null,
        status: user.status,
        kycLevel: user.kycLevel,
        createdAt: user.createdAt.toISOString(),
      },
    };
  }

  async approve(market: Market, userId: string, actor: AuthUser, meta: RequestMeta) {
    await this.decide(market, userId, 'APPROVED', null, actor, meta);
  }

  async reject(market: Market, userId: string, note: string, actor: AuthUser, meta: RequestMeta) {
    await this.decide(market, userId, 'REJECTED', note, actor, meta);
  }

  private async decide(
    market: Market,
    userId: string,
    decision: Extract<BusinessStatus, 'APPROVED' | 'REJECTED'>,
    note: string | null,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    if (!UUID.test(userId)) throw notFound();
    // Çıkar çatışması: görevli kendi kurumsal başvurusuna karar veremez.
    if (actor.market === market && actor.userId === userId) {
      throw new AppException('kyc.errors.businessSelfReview', HttpStatus.CONFLICT);
    }
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      // Yalnızca bekleyen başvuru: iki görevlinin aynı anda karar vermesi tek kayıt üretir.
      const updated = await tx.businessProfile.updateMany({
        where: { userId, status: 'PENDING' },
        data: { status: decision, reviewedAt: now, reviewNote: note, reviewedById: actor.userId },
      });
      if (updated.count === 0) {
        const exists = await tx.businessProfile.findUnique({
          where: { userId },
          select: { userId: true },
        });
        if (!exists) throw notFound();
        throw new AppException('kyc.errors.businessNotPending', HttpStatus.CONFLICT);
      }
      const level = await recalculateKycLevel(tx, userId);
      await this.audit.record(tx, market, {
        action:
          decision === 'APPROVED' ? AUDIT_ACTIONS.businessApproved : AUDIT_ACTIONS.businessRejected,
        actorId: actor.userId,
        targetId: userId,
        meta,
        metadata: { actorMarket: actor.market, kycLevel: level },
      });
    });
    await this.notifications.notifySafely(
      { market, userId },
      { type: 'businessReviewed', data: { decision }, now },
    );
  }
}
