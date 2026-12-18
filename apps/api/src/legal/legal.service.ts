import { getMarketConfig } from '@argus/config';
import {
  LEGAL_DOCUMENT_TYPES,
  LEGAL_SLUGS,
  RECONSENT_TYPES,
  type Locale,
  type Market,
} from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import type { LegalDocumentType } from '../generated/prisma/client.js';
import { DatabaseRouter, type Database } from '../infra/database-router.js';
import { localDate } from '../orders/deadlines.js';
import { recordConsents } from '../privacy/consents.js';
import { currentVersion, documentIn, pendingConsents, PUBLISHED } from './legal-documents.js';

export interface LegalText {
  readonly locale: Locale;
  readonly title: string;
  readonly body: string;
  readonly changeSummary?: string | undefined;
}

export interface PublishInput {
  readonly type: LegalDocumentType;
  readonly requiresReconsent: boolean;
  readonly texts: readonly LegalText[];
}

const notFound = () => new AppException('legal.errors.notFound', HttpStatus.NOT_FOUND);

/**
 * Yasal metinler (Faz 9a, ADR-0066). Bir sürüm türün dillerdeki satırlarıdır ve aynı anda
 * yayımlanır; yayımlanan satır değişmez. Eksik dilde marketin varsayılan dilindeki metin
 * gösterilir (`fallback`).
 */
@Injectable()
export class LegalService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly audit: AuditService,
    private readonly pii: PiiCrypto,
  ) {}

  /** Herkese açık dizin: metni olan her türün güncel sürümü, istenen dilde. */
  async list(market: Market, locale: Locale) {
    const db = this.databases.db(market);
    const items = [];
    for (const type of LEGAL_DOCUMENT_TYPES) {
      const current = await currentVersion(db, type);
      if (!current) continue;
      const found = await documentIn(db, market, type, current.version, locale, {
        title: true,
        publishedAt: true,
      });
      if (!found) continue;
      items.push({
        type,
        slug: LEGAL_SLUGS[type],
        title: found.row.title ?? '',
        version: current.version,
        publishedAt: found.row.publishedAt.toISOString(),
        locale: found.row.locale,
        fallback: found.fallback,
      });
    }
    return { items };
  }

  /** Metin: güncel veya istenen sürüm, istenen dilde; sürüm geçmişiyle. */
  async document(market: Market, type: LegalDocumentType, locale: Locale, version?: string) {
    const db = this.databases.db(market);
    const current = await currentVersion(db, type);
    if (!current) throw notFound();
    const wanted = version ?? current.version;
    const found = await documentIn(db, market, type, wanted, locale, {
      version: true,
      title: true,
      body: true,
      changeSummary: true,
      requiresReconsent: true,
      publishedAt: true,
    });
    if (!found) throw notFound();
    return {
      type,
      slug: LEGAL_SLUGS[type],
      version: found.row.version,
      current: found.row.version === current.version,
      title: found.row.title ?? '',
      body: found.row.body ?? '',
      changeSummary: found.row.changeSummary,
      requiresReconsent: found.row.requiresReconsent,
      publishedAt: found.row.publishedAt.toISOString(),
      locale: found.row.locale,
      fallback: found.fallback,
      versions: await this.versions(db, market, type, locale),
    };
  }

  /** Sürüm geçmişi, yeniden eskiye; özet istenen dilde (yoksa varsayılan dilde). */
  private async versions(db: Database, market: Market, type: LegalDocumentType, locale: Locale) {
    const rows = await db.legalDocument.findMany({
      where: { type, ...PUBLISHED },
      orderBy: [{ publishedAt: 'desc' }, { version: 'desc' }],
      select: {
        version: true,
        locale: true,
        changeSummary: true,
        requiresReconsent: true,
        publishedAt: true,
        publishedById: true,
      },
    });
    const fallbackLocale = getMarketConfig(market).defaultLocale;
    const versions = [...new Set(rows.map((row) => row.version))];
    return versions.map((version) => {
      const same = rows.filter((row) => row.version === version);
      const row =
        same.find((r) => r.locale === locale) ??
        same.find((r) => r.locale === fallbackLocale) ??
        same[0]!;
      return {
        version,
        publishedAt: row.publishedAt.toISOString(),
        changeSummary: row.changeSummary,
        requiresReconsent: row.requiresReconsent,
        locales: same.map((r) => r.locale),
        seeded: same.every((r) => r.publishedById === null),
      };
    });
  }

  /** Yönetim paneli özeti: her tür için güncel sürüm ve dillerdeki başlıklar. */
  async adminView(market: Market) {
    const db = this.databases.db(market);
    const config = getMarketConfig(market);
    const types = [];
    for (const type of LEGAL_DOCUMENT_TYPES) {
      const current = await currentVersion(db, type);
      const rows = current
        ? await db.legalDocument.findMany({
            where: { type, version: current.version, ...PUBLISHED },
            select: { locale: true, title: true },
          })
        : [];
      types.push({
        type,
        slug: LEGAL_SLUGS[type],
        reconsentAllowed: RECONSENT_TYPES.includes(type),
        current: current
          ? {
              version: current.version,
              publishedAt: current.publishedAt.toISOString(),
              requiresReconsent: current.requiresReconsent,
            }
          : null,
        titles: Object.fromEntries(rows.map((row) => [row.locale, row.title ?? ''])),
      });
    }
    return { locales: config.supportedLocales, defaultLocale: config.defaultLocale, types };
  }

  /** Yönetim paneli ayrıntısı: güncel sürümün tüm dillerdeki metni (yeni sürüm formu) ve geçmiş. */
  async adminDocument(market: Market, type: LegalDocumentType) {
    const db = this.databases.db(market);
    const config = getMarketConfig(market);
    const current = await currentVersion(db, type);
    const rows = current
      ? await db.legalDocument.findMany({
          where: { type, version: current.version, ...PUBLISHED },
          select: { locale: true, title: true, body: true, changeSummary: true },
        })
      : [];
    return {
      type,
      slug: LEGAL_SLUGS[type],
      locales: config.supportedLocales,
      defaultLocale: config.defaultLocale,
      reconsentAllowed: RECONSENT_TYPES.includes(type),
      current: current
        ? {
            version: current.version,
            publishedAt: current.publishedAt.toISOString(),
            requiresReconsent: current.requiresReconsent,
          }
        : null,
      texts: rows.map((row) => ({
        locale: row.locale,
        title: row.title ?? '',
        body: row.body ?? '',
        changeSummary: row.changeSummary,
      })),
      versions: await this.versions(db, market, type, config.defaultLocale),
    };
  }

  /**
   * Yeni sürüm yayımı: marketin varsayılan dilindeki metin zorunlu, her dil en fazla bir kez.
   * Sürüm marketin yerel günüdür; aynı gün ikinci yayım `-2`, `-3` ekini alır.
   */
  async publish(market: Market, staff: AuthUser, input: PublishInput, meta: RequestMeta) {
    const config = getMarketConfig(market);
    const locales = input.texts.map((text) => text.locale);
    const unsupported = input.texts.findIndex(
      (text) => !config.supportedLocales.includes(text.locale),
    );
    if (unsupported >= 0) {
      throw invalid(`texts.${unsupported}.locale`, 'invalid_value');
    }
    const duplicate = locales.findIndex((locale, index) => locales.indexOf(locale) !== index);
    if (duplicate >= 0) throw invalid(`texts.${duplicate}.locale`, 'duplicate');
    if (!locales.includes(config.defaultLocale)) {
      throw new AppException('legal.errors.defaultLocaleRequired', HttpStatus.BAD_REQUEST, {
        values: { locale: config.defaultLocale },
      });
    }
    if (input.requiresReconsent && !RECONSENT_TYPES.includes(input.type)) {
      throw invalid('requiresReconsent', 'invalid_value');
    }

    const db = this.databases.db(market);
    const now = new Date();
    const result = await db.$transaction(async (tx) => {
      const day = localDate(now, config.timeZone);
      const taken = await tx.legalDocument.findMany({
        where: { type: input.type, version: { startsWith: day } },
        select: { version: true },
      });
      const used = new Set(taken.map((row) => row.version));
      let version = day;
      for (let n = 2; used.has(version); n += 1) version = `${day}-${n}`;
      for (const text of input.texts) {
        await tx.legalDocument.create({
          data: {
            type: input.type,
            version,
            locale: text.locale,
            title: text.title,
            body: text.body,
            changeSummary: text.changeSummary ?? null,
            requiresReconsent: input.requiresReconsent,
            publishedById: staff.userId,
            publishedAt: now,
          },
        });
      }
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.legalPublished,
        actorId: staff.userId,
        meta,
        metadata: {
          type: input.type,
          version,
          locales,
          requiresReconsent: input.requiresReconsent,
        },
      });
      return { version };
    });
    return { ...(await this.adminDocument(market, input.type)), published: result.version };
  }

  /** Oturumdaki kullanıcının yeniden onay bekleyen metinleri. */
  async pending(auth: AuthUser) {
    return { pending: await pendingConsents(this.databases.db(auth.market), auth.userId) };
  }

  /** Yeniden onay: bekleyen metinlerin güncel sürümü kullanıcının dilinde kabul edilir. */
  async accept(auth: AuthUser, types: readonly LegalDocumentType[], meta: RequestMeta) {
    const db = this.databases.db(auth.market);
    const pending = await pendingConsents(db, auth.userId);
    const accepted = types.filter((type) => pending.includes(type));
    if (accepted.length > 0) {
      const user = await db.user.findUnique({
        where: { id: auth.userId },
        select: { locale: true },
      });
      await db.$transaction(async (tx) => {
        await recordConsents(
          tx,
          {
            market: auth.market,
            userId: auth.userId,
            locale: user?.locale ?? getMarketConfig(auth.market).defaultLocale,
            ipHash: this.pii.hash(auth.market, 'ip', meta.ip),
            userAgent: meta.userAgent ?? null,
          },
          accepted.map((type) => ({ type, granted: true })),
        );
        for (const type of accepted) {
          await this.audit.record(tx, auth.market, {
            action: AUDIT_ACTIONS.consentChanged,
            actorId: auth.userId,
            targetId: auth.userId,
            meta,
            metadata: { type, granted: true },
          });
        }
      });
    }
    return this.pending(auth);
  }
}

function invalid(field: string, code: string) {
  return new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });
}
