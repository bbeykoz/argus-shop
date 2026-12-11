import { EU_COUNTRIES, getMarketConfig } from '@argus/config';
import { HttpStatus, Injectable } from '@nestjs/common';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { taxInfoState, type TaxAddress } from '../finance-reports/dac7.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { ageOn, parseEgn } from './identifiers.js';

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(2)
    .max(max)
    .refine((v) => !/[<>]/.test(v));

export const taxInfoSchema = z.strictObject({
  birthDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  line: text(200),
  city: text(100),
  postalCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9 -]{3,10}$/),
  country: z.enum(EU_COUNTRIES),
});
export type TaxInfoInput = z.output<typeof taxInfoSchema>;

/**
 * DAC7 vergi bilgileri (Faz 8c, ADR-0054): bireysel AB satıcısının doğum tarihi ve adresi.
 * Vergi numarası doğrulanmış kimliktir (ЕГН); doğum tarihi ЕГН'den çıkarılır, çıkarılamazsa
 * formda istenir. Bilgiler şifreli saklanır; satıcı kendi bilgisini görür ve günceller.
 */
@Injectable()
export class TaxInfoService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly audit: AuditService,
  ) {}

  async get(auth: AuthUser, now = new Date()) {
    const db = this.databases.db(auth.market);
    const state = await taxInfoState(db, auth.market, auth.userId, now);
    if (!state.applies) return { ...state, needsBirthDate: false, birthDate: null, address: null };
    const user = await db.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { nationalIdEnc: true, taxInfo: true },
    });
    const encoded = this.encodedBirthDate(auth, user.nationalIdEnc);
    return {
      ...state,
      needsBirthDate: !encoded,
      birthDate: user.taxInfo
        ? this.pii.decrypt(auth.market, user.taxInfo.birthDateEnc)
        : (encoded ?? null),
      address: user.taxInfo
        ? (JSON.parse(this.pii.decrypt(auth.market, user.taxInfo.addressEnc)) as TaxAddress)
        : null,
    };
  }

  async save(auth: AuthUser, input: TaxInfoInput, meta: RequestMeta, now = new Date()) {
    const db = this.databases.db(auth.market);
    const state = await taxInfoState(db, auth.market, auth.userId, now);
    if (!state.applies) {
      throw new AppException('kyc.errors.taxInfoNotApplicable', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const user = await db.user.findUniqueOrThrow({
      where: { id: auth.userId },
      select: { nationalIdEnc: true },
    });
    if (!user.nationalIdEnc) {
      throw new AppException('kyc.errors.identityRequired', HttpStatus.FORBIDDEN);
    }
    const encoded = this.encodedBirthDate(auth, user.nationalIdEnc);
    const birthDate = encoded ?? input.birthDate;
    if (!birthDate) {
      throw new AppException('kyc.errors.birthDateRequired', HttpStatus.BAD_REQUEST);
    }
    const parsed = new Date(`${birthDate}T00:00:00Z`);
    const { minAge } = getMarketConfig(auth.market);
    if (Number.isNaN(parsed.getTime()) || ageOn(parsed, now) < minAge || ageOn(parsed, now) > 120) {
      throw new AppException('kyc.errors.invalidBirthDate', HttpStatus.BAD_REQUEST);
    }
    const address: TaxAddress = {
      line: input.line,
      city: input.city,
      postalCode: input.postalCode,
      country: input.country,
    };
    const data = {
      birthDateEnc: this.pii.encrypt(auth.market, birthDate),
      addressEnc: this.pii.encrypt(auth.market, JSON.stringify(address)),
    };
    await db.$transaction(async (tx) => {
      await tx.sellerTaxInfo.upsert({
        where: { userId: auth.userId },
        create: { userId: auth.userId, ...data },
        update: data,
      });
      await this.audit.record(tx, auth.market, {
        action: AUDIT_ACTIONS.taxInfoSaved,
        actorId: auth.userId,
        targetId: auth.userId,
        meta,
        metadata: { country: input.country },
      });
    });
    return this.get(auth, now);
  }

  /** ЕГН'deki doğum tarihi (`yyyy-aa-gg`); kimlik yoksa veya çıkarılamazsa `undefined`. */
  private encodedBirthDate(auth: AuthUser, nationalIdEnc: string | null): string | undefined {
    if (!nationalIdEnc) return undefined;
    if (getMarketConfig(auth.market).nationalIdType !== 'EGN') return undefined;
    return parseEgn(this.pii.decrypt(auth.market, nationalIdEnc))?.toISOString().slice(0, 10);
  }
}
