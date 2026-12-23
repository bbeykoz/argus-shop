import { getMarketConfig } from '@argus/config';
import { sameName } from '@argus/i18n';
import { decodeId, encodeId } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { electronicFormatIBAN, extractIBAN, isValidIBAN } from 'ibantools';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { BankAccount } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { recalculateKycLevel } from './kyc-level.js';
import { IbanVerifier } from './providers.js';

export interface BankAccountInput {
  readonly iban: string;
  readonly holderName: string;
}

const notFound = () => new AppException('kyc.errors.bankAccountNotFound', HttpStatus.NOT_FOUND);

/** IBAN'ı boşluksuz büyük harfe çevirir; geçersizse `undefined`. */
export function normalizeIban(raw: string): { iban: string; country: string } | undefined {
  const iban = electronicFormatIBAN(raw);
  if (!iban || !isValidIBAN(iban)) return undefined;
  return { iban, country: extractIBAN(iban).countryCode ?? iban.slice(0, 2) };
}

/** Ekranda gösterilecek maske: ülke kodu ve son 4 hane (`TR** **** 1326`). */
export function maskIban(country: string, last4: string): string {
  return `${country}** **** ${last4}`;
}

/**
 * Para çekme hesapları (KYC seviye 2'nin ikinci adımı). IBAN sahibi adı, doğrulanmış kimlik
 * adıyla veya onaylı kurumsal unvanla aynı olmalı; aksi halde başkasının hesabına para
 * çekilebilir (CLAUDE.md 1.3: dolandırıcılık). IBAN tüm marketlerde tek hesaba bağlanır.
 */
@Injectable()
export class BankAccountsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly pii: PiiCrypto,
    private readonly verifier: IbanVerifier,
    private readonly audit: AuditService,
  ) {}

  async list(auth: AuthUser) {
    const rows = await this.databases.db(auth.market).bankAccount.findMany({
      where: { userId: auth.userId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((row) => this.view(auth, row));
  }

  async add(auth: AuthUser, input: BankAccountInput, meta: RequestMeta) {
    const { market } = auth;
    const config = getMarketConfig(market);
    const db = this.databases.db(market);
    const user = await db.user.findUnique({
      where: { id: auth.userId },
      include: { business: { select: { status: true, legalName: true } } },
    });
    if (!user || user.status === 'DELETED') {
      throw new AppException('common.errors.unauthorized', HttpStatus.UNAUTHORIZED);
    }
    if (!user.identityVerifiedAt || !user.legalNameEnc) {
      throw new AppException('kyc.errors.identityRequired', HttpStatus.FORBIDDEN);
    }

    const normalized = normalizeIban(input.iban);
    if (!normalized || normalized.country !== config.ibanCountryCode) {
      throw new AppException('kyc.errors.invalidIban', HttpStatus.BAD_REQUEST, {
        values: { country: config.ibanCountryCode },
      });
    }
    const { iban, country } = normalized;

    const allowedNames = [this.pii.decrypt(market, user.legalNameEnc)];
    if (user.business?.status === 'APPROVED') allowedNames.push(user.business.legalName);
    if (!allowedNames.some((name) => sameName(name, input.holderName))) {
      throw new AppException('kyc.errors.ibanNameMismatch', HttpStatus.UNPROCESSABLE_ENTITY);
    }

    const owners = await Promise.all(
      this.databases.marketsStartingWith(market).map(async (m) => {
        const row = await this.databases.db(m).bankAccount.findFirst({
          where: { ibanHash: this.pii.hash(m, 'iban', iban), deletedAt: null },
          select: { userId: true },
        });
        return row && { market: m, userId: row.userId };
      }),
    );
    for (const owner of owners) {
      if (!owner) continue;
      if (owner.market === market && owner.userId === user.id) {
        throw new AppException('kyc.errors.ibanExists', HttpStatus.CONFLICT);
      }
      throw new AppException('kyc.errors.ibanInUse', HttpStatus.CONFLICT);
    }

    if (!(await this.verifier.matches({ market, iban, holderName: input.holderName }))) {
      throw new AppException('kyc.errors.ibanOwnershipFailed', HttpStatus.UNPROCESSABLE_ENTITY);
    }

    const ibanHash = this.pii.hash(market, 'iban', iban);
    const row = await db
      .$transaction(async (tx) => {
        const existing = await tx.bankAccount.count({
          where: { userId: user.id, deletedAt: null },
        });
        const created = await tx.bankAccount.create({
          data: {
            userId: user.id,
            country,
            ibanHash,
            ibanEnc: this.pii.encrypt(market, iban),
            last4: iban.slice(-4),
            holderNameEnc: this.pii.encrypt(market, input.holderName.trim()),
            isDefault: existing === 0,
            verifiedAt: new Date(),
          },
        });
        await recalculateKycLevel(tx, user.id);
        await this.audit.record(tx, market, {
          action: AUDIT_ACTIONS.bankAccountAdded,
          actorId: user.id,
          targetId: created.id,
          meta,
          metadata: { verifier: this.verifier.name },
        });
        return created;
      })
      .catch(async (error: unknown) => {
        // Ön denetimden sonra aynı IBAN eşzamanlı eklendi: kısmi benzersiz dizin keser (ADR-0088).
        if ((error as { code?: unknown } | null)?.code !== 'P2002') throw error;
        const winner = await db.bankAccount.findFirst({
          where: { ibanHash, deletedAt: null },
          select: { userId: true },
        });
        throw new AppException(
          winner?.userId === user.id ? 'kyc.errors.ibanExists' : 'kyc.errors.ibanInUse',
          HttpStatus.CONFLICT,
        );
      });
    return this.view(auth, row);
  }

  async remove(auth: AuthUser, publicId: string, meta: RequestMeta): Promise<void> {
    const decoded = decodeId(publicId);
    if (!decoded || decoded.market !== auth.market) throw notFound();
    const db = this.databases.db(auth.market);
    await db.$transaction(async (tx) => {
      const account = await tx.bankAccount.findFirst({
        where: { id: decoded.uuid, userId: auth.userId, deletedAt: null },
      });
      if (!account) throw notFound();
      await tx.bankAccount.update({
        where: { id: account.id },
        data: { deletedAt: new Date(), isDefault: false },
      });
      if (account.isDefault) {
        const next = await tx.bankAccount.findFirst({
          where: { userId: auth.userId, deletedAt: null },
          orderBy: { createdAt: 'asc' },
        });
        if (next)
          await tx.bankAccount.update({ where: { id: next.id }, data: { isDefault: true } });
      }
      await recalculateKycLevel(tx, auth.userId);
      await this.audit.record(tx, auth.market, {
        action: AUDIT_ACTIONS.bankAccountRemoved,
        actorId: auth.userId,
        targetId: account.id,
        meta,
      });
    });
  }

  private view(auth: AuthUser, row: BankAccount) {
    return {
      id: encodeId(auth.market, row.id),
      country: row.country,
      ibanMasked: maskIban(row.country, row.last4),
      last4: row.last4,
      holderName: this.pii.decrypt(auth.market, row.holderNameEnc),
      isDefault: row.isDefault,
      verified: row.verifiedAt !== null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
