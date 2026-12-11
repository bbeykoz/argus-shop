import { randomUUID } from 'node:crypto';
import { getMarketConfig } from '@argus/config';
import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { ENV, type Env } from '../config/env.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { BusinessProfile } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { StorageService } from '../storage/storage.service.js';
import { type BusinessIdType, isValidBusinessId } from './identifiers.js';
import { recalculateKycLevel } from './kyc-level.js';

export interface BusinessInput {
  readonly taxIdType: BusinessIdType;
  readonly taxId: string;
  readonly legalName: string;
  readonly taxOffice?: string | undefined;
  readonly vatNumber?: string | undefined;
  readonly addressLine: string;
  readonly city: string;
  readonly district?: string | undefined;
  readonly postalCode?: string | undefined;
  readonly invoiceEmail?: string | undefined;
}

/** Kabul edilen belge türleri → dosya uzantısı. */
export const DOCUMENT_TYPES = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
} as const;
export type DocumentContentType = keyof typeof DOCUMENT_TYPES;
export const MAX_DOCUMENT_MEGABYTES = 10;
const MAX_DOCUMENT_BYTES = MAX_DOCUMENT_MEGABYTES * 1024 * 1024;

const EDITABLE = new Set<BusinessProfile['status']>(['DRAFT', 'REJECTED']);

/**
 * Kurumsal mağaza bilgileri ve belgeleri (KYC seviye 3). Vergi levhası / ticaret sicili gibi
 * belgeler istemciden doğrudan depolamaya yüklenir; gönderimden sonra inceleme beklenir
 * (yönetim ekranı: Faz 8a, ADR-0052). `BUSINESS_REVIEW_MODE=auto` yalnızca yerel geliştirme içindir.
 */
@Injectable()
export class BusinessService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly storage: StorageService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async get(auth: AuthUser) {
    const business = await this.databases
      .db(auth.market)
      .businessProfile.findUnique({ where: { userId: auth.userId } });
    return business ? this.view(auth, business) : null;
  }

  async save(auth: AuthUser, input: BusinessInput, meta: RequestMeta) {
    const { market } = auth;
    const db = this.databases.db(market);
    const user = await this.verifiedUser(auth);
    if (user.business && !EDITABLE.has(user.business.status)) {
      throw new AppException('kyc.errors.businessLocked', HttpStatus.CONFLICT);
    }

    const { businessIdTypes } = getMarketConfig(market);
    if (
      !(businessIdTypes as readonly string[]).includes(input.taxIdType) ||
      !isValidBusinessId(input.taxIdType, input.taxId)
    ) {
      throw new AppException('kyc.errors.invalidTaxId', HttpStatus.BAD_REQUEST);
    }
    // Şahıs şirketinde vergi numarası sahibinin T.C. kimlik numarasıdır.
    if (
      input.taxIdType === 'TCKN' &&
      this.pii.hash(market, 'nationalId', input.taxId) !== user.nationalIdHash
    ) {
      throw new AppException('kyc.errors.taxIdMismatch', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const taxIdHash = this.pii.hash(market, 'taxId', `${input.taxIdType}:${input.taxId}`);
    const owner = await db.businessProfile.findUnique({
      where: { taxIdHash },
      select: { userId: true },
    });
    if (owner && owner.userId !== user.id) {
      throw new AppException('kyc.errors.taxIdInUse', HttpStatus.CONFLICT);
    }

    const data = {
      taxIdType: input.taxIdType,
      taxIdHash,
      taxIdEnc: this.pii.encrypt(market, input.taxId),
      legalName: input.legalName,
      taxOffice: input.taxOffice ?? null,
      vatNumber: input.vatNumber ?? null,
      addressLine: input.addressLine,
      city: input.city,
      district: input.district ?? null,
      postalCode: input.postalCode ?? null,
      invoiceEmail: input.invoiceEmail ?? null,
      status: 'DRAFT' as const,
    };
    const business = await db.$transaction(async (tx) => {
      const saved = await tx.businessProfile.upsert({
        where: { userId: user.id },
        create: { userId: user.id, ...data },
        update: data,
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.businessSaved,
        actorId: user.id,
        targetId: user.id,
        meta,
        metadata: { taxIdType: input.taxIdType },
      });
      return saved;
    });
    return this.view(auth, business);
  }

  /** Belge yüklemek için süreli, imzalı PUT adresi üretir. */
  async createDocumentUpload(auth: AuthUser, contentType: DocumentContentType, size: number) {
    const user = await this.verifiedUser(auth);
    this.editable(user.business);
    if (!(contentType in DOCUMENT_TYPES) || size <= 0 || size > MAX_DOCUMENT_BYTES) {
      throw this.invalidDocument();
    }
    const key = `${this.documentPrefix(auth)}${randomUUID()}.${DOCUMENT_TYPES[contentType]}`;
    return this.storage.createUpload(key, contentType, size);
  }

  async submit(auth: AuthUser, documentKeys: readonly string[], meta: RequestMeta) {
    const { market } = auth;
    const user = await this.verifiedUser(auth);
    this.editable(user.business);

    const prefix = this.documentPrefix(auth);
    const keys = [...new Set(documentKeys)];
    for (const key of keys) {
      if (!key.startsWith(prefix) || key.slice(prefix.length).includes('/')) {
        throw new AppException('kyc.errors.documentMissing', HttpStatus.UNPROCESSABLE_ENTITY);
      }
      const object = await this.storage.head(key);
      if (!object) {
        throw new AppException('kyc.errors.documentMissing', HttpStatus.UNPROCESSABLE_ENTITY);
      }
      if (!(object.contentType in DOCUMENT_TYPES) || object.size > MAX_DOCUMENT_BYTES) {
        throw this.invalidDocument();
      }
    }

    const now = new Date();
    const autoApprove = this.env.BUSINESS_REVIEW_MODE === 'auto';
    const business = await this.databases.db(market).$transaction(async (tx) => {
      const updated = await tx.businessProfile.update({
        where: { userId: user.id },
        data: {
          documentKeys: keys,
          status: autoApprove ? 'APPROVED' : 'PENDING',
          submittedAt: now,
          reviewedAt: autoApprove ? now : null,
          reviewNote: null,
          reviewedById: null,
        },
      });
      await recalculateKycLevel(tx, user.id);
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.businessSubmitted,
        actorId: user.id,
        targetId: user.id,
        meta,
        metadata: { documents: keys.length, review: this.env.BUSINESS_REVIEW_MODE },
      });
      return updated;
    });
    return this.view(auth, business);
  }

  private async verifiedUser(auth: AuthUser) {
    const user = await this.databases.db(auth.market).user.findUnique({
      where: { id: auth.userId },
      include: { business: true },
    });
    if (!user || user.status === 'DELETED') {
      throw new AppException('common.errors.unauthorized', HttpStatus.UNAUTHORIZED);
    }
    if (!user.identityVerifiedAt) {
      throw new AppException('kyc.errors.identityRequired', HttpStatus.FORBIDDEN);
    }
    return user;
  }

  private editable(business: BusinessProfile | null): asserts business is BusinessProfile {
    if (!business) throw new AppException('kyc.errors.businessMissing', HttpStatus.CONFLICT);
    if (!EDITABLE.has(business.status)) {
      throw new AppException('kyc.errors.businessLocked', HttpStatus.CONFLICT);
    }
  }

  private documentPrefix(auth: AuthUser): string {
    return `kyc/business/${auth.market.toLowerCase()}/${auth.userId}/`;
  }

  private invalidDocument() {
    return new AppException('kyc.errors.invalidDocument', HttpStatus.BAD_REQUEST, {
      values: { megabytes: MAX_DOCUMENT_MEGABYTES },
    });
  }

  private view(auth: AuthUser, business: BusinessProfile) {
    const taxId = this.pii.decrypt(auth.market, business.taxIdEnc);
    return {
      status: business.status,
      taxIdType: business.taxIdType,
      taxIdLast4: taxId.slice(-4),
      legalName: business.legalName,
      taxOffice: business.taxOffice,
      vatNumber: business.vatNumber,
      addressLine: business.addressLine,
      city: business.city,
      district: business.district,
      postalCode: business.postalCode,
      invoiceEmail: business.invoiceEmail,
      documentCount: business.documentKeys.length,
      submittedAt: business.submittedAt?.toISOString() ?? null,
      reviewedAt: business.reviewedAt?.toISOString() ?? null,
      reviewNote: business.reviewNote,
    };
  }
}
