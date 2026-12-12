import { getMarketConfig } from '@argus/config';
import { createTranslator } from '@argus/i18n';
import { decodeId, encodeId, isLocale, MARKETS, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { addDays, resolveRange } from '../finance/finance-dashboard.service.js';
import type { ReportExport, ReportKind } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { localDate } from '../orders/deadlines.js';
import { PaymentProviders } from '../payments/payment.provider.js';
import { StorageService } from '../storage/storage.service.js';
import { adsReport } from './ads-report.js';
import { commissionReport } from './commission-report.js';
import { dac7Report } from './dac7.js';
import type { ReportContext, ReportOutput } from './report-context.js';
import { settlementReport } from './settlement-report.js';
import { buildXlsx, XLSX_CONTENT_TYPE } from './xlsx.js';

export const REPORT_PAGE_SIZE = 20;
/** Kuruluş raporu sağlayıcı API'sinden okunur: dönem en çok 31 gün. */
export const SETTLEMENT_MAX_DAYS = 31;
/** İndirme bağlantısı kısa ömürlüdür; her indirme denetim kaydına yazılır. */
export const DOWNLOAD_SECONDS = 300;
const DAY_MS = 86_400_000;
/** DAC7 ilk raporlama yılı (direktif 2023'ten itibaren). */
const DAC7_FIRST_YEAR = 2023;

export type ReportRequest =
  | {
      readonly kind: 'COMMISSION' | 'SETTLEMENT' | 'ADS';
      readonly from?: string;
      readonly to?: string;
    }
  | { readonly kind: 'DAC7'; readonly year: number };

const day = (date: Date) => date.toISOString().slice(0, 10);
const dayValue = (value: string) => new Date(`${value}T00:00:00Z`);

/**
 * Finans raporları (Faz 8c, ADR-0054): istek kuyruğa girer, dosya arka planda üretilip özel
 * depoya yazılır; indirme kısa ömürlü imzalı bağlantıyla. Dosyalar saklama süresi sonunda silinir.
 */
@Injectable()
export class FinanceReportsService {
  private readonly logger = new Logger(FinanceReportsService.name);

  constructor(
    private readonly databases: DatabaseRouter,
    private readonly storage: StorageService,
    private readonly providers: PaymentProviders,
    private readonly pii: PiiCrypto,
    private readonly audit: AuditService,
  ) {}

  /** İsteği kaydeder; aynı tür ve dönemde bekleyen istek varsa onu döner. */
  async request(
    market: Market,
    input: ReportRequest,
    locale: string,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<{
    readonly report: ReturnType<FinanceReportsService['view']>;
    readonly created: boolean;
  }> {
    const config = getMarketConfig(market);
    const period = this.period(market, input, now);
    const db = this.databases.db(market);
    const existing = await db.reportExport.findFirst({
      where: {
        kind: input.kind,
        status: 'PENDING',
        fromDay: dayValue(period.from),
        toDay: dayValue(period.to),
      },
    });
    if (existing) return { report: this.view(market, existing), created: false };
    const row = await db.$transaction(async (tx) => {
      const created = await tx.reportExport.create({
        data: {
          kind: input.kind,
          fromDay: dayValue(period.from),
          toDay: dayValue(period.to),
          locale: isLocale(locale) ? locale : config.defaultLocale,
          requestedById: actor.userId,
        },
      });
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.reportRequested,
        actorId: actor.userId,
        targetId: created.id,
        meta,
        metadata: { actorMarket: actor.market, kind: input.kind, ...period },
      });
      return created;
    });
    return { report: this.view(market, row), created: true };
  }

  async list(market: Market, page: number) {
    const rows = await this.databases.db(market).reportExport.findMany({
      orderBy: { createdAt: 'desc' },
      skip: page * REPORT_PAGE_SIZE,
      take: REPORT_PAGE_SIZE + 1,
    });
    return {
      items: rows.slice(0, REPORT_PAGE_SIZE).map((r) => this.view(market, r)),
      hasMore: rows.length > REPORT_PAGE_SIZE,
      kinds: this.kinds(market),
    };
  }

  /** Hazır dosya için kısa ömürlü bağlantı; her indirme denetlenir. */
  async download(
    market: Market,
    publicId: string,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ): Promise<{ readonly url: string }> {
    const row = await this.find(market, publicId);
    if (row.status !== 'DONE' || !row.fileKey || (row.expiresAt && row.expiresAt <= now)) {
      throw new AppException('payment.errors.reportNotReady', HttpStatus.CONFLICT);
    }
    const url = await this.storage.createDownload(
      row.fileKey,
      DOWNLOAD_SECONDS,
      this.filename(market, row),
    );
    await this.audit.record(this.databases.db(market), market, {
      action: AUDIT_ACTIONS.reportDownloaded,
      actorId: actor.userId,
      targetId: row.id,
      meta,
      metadata: { actorMarket: actor.market, kind: row.kind },
    });
    return { url };
  }

  /** Arka plan işi: dosyayı üretir ve yazar. Bekleyen olmayan istek atlanır. */
  async process(market: Market, id: string, now = new Date()): Promise<'DONE' | 'SKIPPED'> {
    const db = this.databases.db(market);
    const row = await db.reportExport.findUnique({ where: { id } });
    if (row?.status !== 'PENDING') return 'SKIPPED';
    const config = getMarketConfig(market);
    const locale = (isLocale(row.locale) ? row.locale : config.defaultLocale) as Locale;
    const ctx: ReportContext = {
      db,
      market,
      locale,
      t: createTranslator(locale),
      fromDay: day(row.fromDay),
      toDay: day(row.toDay),
      timeZone: config.timeZone,
    };
    const output = await this.build(row.kind, ctx);
    const symbol = config.currency === 'EUR' ? '€' : '₺';
    const file = buildXlsx(output.sheets, { currencySymbol: symbol });
    const key = `reports/${market.toLowerCase()}/${row.id}.xlsx`;
    await this.storage.put(key, file, XLSX_CONTENT_TYPE);
    await db.reportExport.update({
      where: { id: row.id },
      data: {
        status: 'DONE',
        fileKey: key,
        rowCount: output.rowCount,
        completedAt: now,
        expiresAt: new Date(now.getTime() + config.finance.reportRetentionDays * DAY_MS),
      },
    });
    return 'DONE';
  }

  async markFailed(market: Market, id: string, error: string): Promise<void> {
    await this.databases.db(market).reportExport.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'FAILED', error: error.slice(0, 500) },
    });
  }

  /** Saklama süresi dolan dosyaları siler (kişisel veri içerebilir: DAC7). */
  async sweep(now = new Date()): Promise<number> {
    let expired = 0;
    for (const market of MARKETS) {
      const db = this.databases.db(market);
      const rows = await db.reportExport.findMany({
        where: { status: 'DONE', expiresAt: { lte: now } },
        take: 200,
      });
      for (const row of rows) {
        try {
          if (row.fileKey) await this.storage.delete(row.fileKey);
          await db.reportExport.update({
            where: { id: row.id },
            data: { status: 'EXPIRED', fileKey: null },
          });
          expired++;
        } catch (error) {
          this.logger.error(`Rapor dosyası silinemedi (${row.id}): ${(error as Error).message}`);
        }
      }
    }
    return expired;
  }

  /** Bu markette istenebilen rapor türleri (DAC7 yalnızca AB). */
  kinds(market: Market): ReportKind[] {
    return getMarketConfig(market).finance.dac7
      ? ['COMMISSION', 'SETTLEMENT', 'ADS', 'DAC7']
      : ['COMMISSION', 'SETTLEMENT', 'ADS'];
  }

  private build(kind: ReportKind, ctx: ReportContext): Promise<ReportOutput> {
    switch (kind) {
      case 'COMMISSION':
        return commissionReport(ctx);
      case 'SETTLEMENT':
        return settlementReport(ctx, this.providers.for(ctx.market));
      case 'DAC7':
        return dac7Report(ctx, this.pii);
      case 'ADS':
        return adsReport(ctx);
    }
  }

  private period(market: Market, input: ReportRequest, now: Date) {
    if (!this.kinds(market).includes(input.kind)) {
      throw new AppException('payment.errors.reportUnavailable', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const { timeZone } = getMarketConfig(market);
    if (input.kind === 'DAC7') {
      const current = Number(localDate(now, timeZone).slice(0, 4));
      if (!Number.isInteger(input.year) || input.year < DAC7_FIRST_YEAR || input.year > current) {
        throw new AppException('payment.errors.reportPeriod', HttpStatus.UNPROCESSABLE_ENTITY);
      }
      return { from: `${input.year}-01-01`, to: `${input.year}-12-31` };
    }
    const range = resolveRange({ from: input.from, to: input.to }, timeZone, now);
    if (input.kind === 'SETTLEMENT') {
      const earliest = addDays(range.to, -(SETTLEMENT_MAX_DAYS - 1));
      return { from: range.from < earliest ? earliest : range.from, to: range.to };
    }
    return range;
  }

  private async find(market: Market, publicId: string): Promise<ReportExport> {
    const decoded = decodeId(publicId);
    const notFound = new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
    if (decoded?.market !== market) throw notFound;
    const row = await this.databases
      .db(market)
      .reportExport.findUnique({ where: { id: decoded.uuid } });
    if (!row) throw notFound;
    return row;
  }

  private filename(market: Market, row: ReportExport): string {
    const from = day(row.fromDay);
    const to = day(row.toDay);
    const period = row.kind === 'DAC7' ? from.slice(0, 4) : `${from}_${to}`;
    return `argus-${market.toLowerCase()}-${row.kind.toLowerCase()}-${period}.xlsx`;
  }

  view(market: Market, row: ReportExport) {
    return {
      id: encodeId(market, row.id),
      kind: row.kind,
      status: row.status,
      from: day(row.fromDay),
      to: day(row.toDay),
      rowCount: row.rowCount,
      error: row.status === 'FAILED' ? row.error : null,
      createdAt: row.createdAt.toISOString(),
      completedAt: row.completedAt?.toISOString() ?? null,
      expiresAt: row.expiresAt?.toISOString() ?? null,
    };
  }
}
