import {
  applyFeeOverrides,
  feeRuleSchema,
  getMarketConfig,
  withFeeTable,
  type FeeOverride as FeeOverrideInput,
  type FeeRule,
  type FeeTable,
  type PaymentsConfig,
} from '@argus/config';
import { encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { FeeOverride, Prisma } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';

/** Panelden yapılan değişiklik bu süre içinde bütün API örneklerine yansır. */
export const FEE_CACHE_MS = 30_000;
export const FEE_HISTORY_LIMIT = 50;

/** Kayıttaki genel kural anahtarı (benzersizlik için boş metin). */
const MARKET_KEY = '';

export const feeRulePatchSchema = feeRuleSchema.partial().strict();

export interface FeeOverrideInputBody {
  readonly categoryKey: string | null;
  readonly mediated: boolean;
  readonly rule: Partial<FeeRule>;
}

const validation = (field: string, code = 'invalid') =>
  new AppException('common.errors.validation', HttpStatus.BAD_REQUEST, {
    fields: [{ field, code }],
  });

const toInput = (row: FeeOverride): FeeOverrideInput => ({
  categoryKey: row.categoryKey === MARKET_KEY ? null : row.categoryKey,
  mediated: row.mediated,
  rule: feeRulePatchSchema.parse(row.rule),
});

/**
 * Komisyon ve hizmet bedeli tablosu (Faz 6f, ADR-0042). Yapılandırma dosyası varsayılan; yönetim
 * panelinden (ADMIN) girilen market, kategori ve aracılık istisnaları onu ezer. Yalnızca yeni
 * siparişlere uygulanır: açılmış siparişin tutar dökümü siparişte saklıdır. Tablo market başına
 * kısa süre önbellekte tutulur; yazan örnek kendi önbelleğini hemen temizler.
 */
@Injectable()
export class FeesService {
  private readonly cache = new Map<Market, { readonly at: number; readonly table: FeeTable }>();

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly audit: AuditService,
  ) {}

  /** Geçerli ücret tablosu (yapılandırma + panel istisnaları). */
  async table(market: Market, now = Date.now()): Promise<FeeTable> {
    const cached = this.cache.get(market);
    if (cached && now - cached.at < FEE_CACHE_MS) return cached.table;
    const rows = await this.databases.db(market).feeOverride.findMany({
      orderBy: [{ categoryKey: 'asc' }, { mediated: 'asc' }],
    });
    const table = applyFeeOverrides(getMarketConfig(market).payments, rows.map(toInput));
    this.cache.set(market, { at: now, table });
    return table;
  }

  /** Sipariş hesabında kullanılacak ödeme ayarları. */
  async payments(market: Market): Promise<PaymentsConfig> {
    return withFeeTable(getMarketConfig(market).payments, await this.table(market));
  }

  invalidate(market: Market): void {
    this.cache.delete(market);
  }

  /** Yönetim görünümü: yapılandırma, geçerli tablo, istisnalar ve son değişiklikler. */
  async adminView(market: Market) {
    const db = this.databases.db(market);
    const { fees, categoryFees, mediatedCategoryFees } = getMarketConfig(market).payments;
    const [rows, history] = await Promise.all([
      db.feeOverride.findMany({ orderBy: [{ categoryKey: 'asc' }, { mediated: 'asc' }] }),
      db.auditLog.findMany({
        where: {
          action: { in: [AUDIT_ACTIONS.feeOverrideSaved, AUDIT_ACTIONS.feeOverrideDeleted] },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: FEE_HISTORY_LIMIT,
      }),
    ]);
    this.invalidate(market);
    return {
      currency: getMarketConfig(market).currency,
      config: { fees, categoryFees, mediatedCategoryFees },
      effective: await this.table(market),
      overrides: rows.map((row) => ({
        ...toInput(row),
        updatedAt: row.updatedAt.toISOString(),
        updatedBy: encodeId(row.updatedByMarket, row.updatedById),
      })),
      history: history.map((entry) => ({
        action: entry.action,
        actorId: entry.actorId,
        metadata: entry.metadata,
        createdAt: entry.createdAt.toISOString(),
      })),
    };
  }

  async save(market: Market, auth: AuthUser, input: FeeOverrideInputBody, meta: RequestMeta) {
    const categoryKey = await this.checkTarget(market, input);
    if (Object.keys(input.rule).length === 0) throw validation('rule', 'too_small');
    const db = this.databases.db(market);
    const key = { categoryKey: categoryKey ?? MARKET_KEY, mediated: input.mediated };
    const previous = await db.feeOverride.findUnique({ where: { categoryKey_mediated: key } });
    // Önceki kayıt da yeniyle değişir (alanlar birleştirilmez): panel formu bütün alanları gönderir.
    const candidate = applyFeeOverrides(getMarketConfig(market).payments, [
      ...(await this.otherOverrides(market, key)),
      { categoryKey, mediated: input.mediated, rule: input.rule },
    ]);
    this.assertConsistent(candidate);
    await db.$transaction(async (tx) => {
      await tx.feeOverride.upsert({
        where: { categoryKey_mediated: key },
        create: { ...key, ...this.writer(auth), rule: input.rule as Prisma.InputJsonObject },
        update: { ...this.writer(auth), rule: input.rule as Prisma.InputJsonObject },
      });
      await this.record(tx, market, auth, AUDIT_ACTIONS.feeOverrideSaved, meta, {
        categoryKey,
        mediated: input.mediated,
        before: (previous?.rule as Prisma.InputJsonObject | undefined) ?? null,
        after: input.rule as Prisma.InputJsonObject,
      });
    });
    this.invalidate(market);
    return this.adminView(market);
  }

  async remove(
    market: Market,
    auth: AuthUser,
    target: Omit<FeeOverrideInputBody, 'rule'>,
    meta: RequestMeta,
  ) {
    const key = { categoryKey: target.categoryKey ?? MARKET_KEY, mediated: target.mediated };
    const db = this.databases.db(market);
    const removed = await db.$transaction(async (tx) => {
      const previous = await tx.feeOverride.findUnique({ where: { categoryKey_mediated: key } });
      if (!previous) return false;
      await tx.feeOverride.delete({ where: { id: previous.id } });
      await this.record(tx, market, auth, AUDIT_ACTIONS.feeOverrideDeleted, meta, {
        categoryKey: target.categoryKey,
        mediated: target.mediated,
        before: previous.rule as Prisma.InputJsonObject,
        after: null,
      });
      return true;
    });
    if (!removed) {
      throw new AppException('payment.errors.feeOverrideNotFound', HttpStatus.NOT_FOUND);
    }
    this.invalidate(market);
    return this.adminView(market);
  }

  /** Genel kural yalnızca aracısız; kategori anahtarı katalogda olmalı. */
  private async checkTarget(market: Market, input: Omit<FeeOverrideInputBody, 'rule'>) {
    if (input.categoryKey === null) {
      if (input.mediated) throw validation('mediated');
      return null;
    }
    const category = await this.databases
      .db(market)
      .category.findUnique({ where: { key: input.categoryKey }, select: { id: true } });
    if (!category) {
      throw new AppException('catalog.errors.categoryNotFound', HttpStatus.UNPROCESSABLE_ENTITY, {
        fields: [{ field: 'categoryKey', code: 'invalid' }],
      });
    }
    return input.categoryKey;
  }

  private async otherOverrides(
    market: Market,
    key: { categoryKey: string; mediated: boolean },
  ): Promise<FeeOverrideInput[]> {
    const rows = await this.databases.db(market).feeOverride.findMany({
      where: { NOT: { categoryKey: key.categoryKey, mediated: key.mediated } },
    });
    return rows.map(toInput);
  }

  /**
   * Komisyonun alt sınırı üst sınırını aşamaz: geçerli tablonun her kuralında (genel kural ve
   * istisnaların genel kuralla birleşimi) denetlenir.
   */
  private assertConsistent(table: FeeTable): void {
    const rules = [
      table.fees,
      ...Object.values(table.categoryFees).map((r) => ({ ...table.fees, ...r })),
      ...Object.values(table.mediatedCategoryFees).map((r) => ({ ...table.fees, ...r })),
    ];
    for (const rule of rules) {
      const max = rule.sellerCommissionMaxMinor;
      if (max !== null && rule.sellerCommissionMinMinor > max) {
        throw new AppException('payment.errors.feeRangeInvalid', HttpStatus.UNPROCESSABLE_ENTITY, {
          fields: [{ field: 'rule.sellerCommissionMinMinor', code: 'invalid' }],
        });
      }
    }
  }

  private writer(auth: AuthUser) {
    return { updatedById: auth.userId, updatedByMarket: auth.market };
  }

  private record(
    tx: Prisma.TransactionClient,
    market: Market,
    auth: AuthUser,
    action: (typeof AUDIT_ACTIONS)[keyof typeof AUDIT_ACTIONS],
    meta: RequestMeta,
    metadata: Prisma.InputJsonObject,
  ) {
    return this.audit.record(tx, market, {
      action,
      actorId: auth.userId,
      meta,
      metadata: { ...metadata, ...(auth.market !== market ? { actorMarket: auth.market } : {}) },
    });
  }
}
