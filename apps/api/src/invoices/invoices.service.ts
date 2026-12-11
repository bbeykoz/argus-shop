import { getMarketConfig } from '@argus/config';
import { createTranslator, type MessageKey } from '@argus/i18n';
import { decodeId, encodeId, type Currency, type Locale, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PiiCrypto } from '../crypto/pii-crypto.service.js';
import { formatAddress, type TaxAddress } from '../finance-reports/dac7.js';
import type { Invoice, InvoiceLine, InvoiceStatus } from '../generated/prisma/client.js';
import { DatabaseRouter, type Database } from '../infra/database-router.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { localDate } from '../orders/deadlines.js';
import { StorageService } from '../storage/storage.service.js';
import { EInvoiceProviders } from './e-invoice.provider.js';
import { nextInvoiceNumber } from './invoice-number.js';
import {
  isClosedPeriod,
  isPeriod,
  mergeLines,
  periodCommissions,
  periodPromotions,
  periodSubscriptions,
  totalsOf,
  type InvoiceLineDraft,
} from './invoice-period.js';
import { storedItems } from '../promotions/promotion-settlement.js';
import { invoiceDocument, renderInvoicePdf, type InvoiceView } from './invoice-pdf.js';

export const INVOICE_PAGE_SIZE = 20;
/** İndirme bağlantısı kısa ömürlü; personel indirmesi denetlenir. */
export const INVOICE_DOWNLOAD_SECONDS = 300;
const PDF_TYPE = 'application/pdf';

interface Recipient {
  readonly business: boolean;
  readonly nameEnc: string;
  readonly taxIdEnc: string | null;
  readonly taxOffice: string | null;
  readonly vatNumber: string | null;
  readonly addressEnc: string | null;
}

export interface InvoiceFilter {
  readonly status?: InvoiceStatus;
  readonly period?: string;
  readonly page: number;
}

/**
 * Komisyon faturaları (Faz 8d, ADR-0055): her ay başında önceki ay için satıcı başına toplu
 * fatura. Kesim iki adımdır: (1) dönem işi satırları defterden hesaplar, numarayı verir ve
 * kaydı `PENDING` yazar; (2) kesim işi PDF'i üretir, e-fatura sağlayıcısına gönderir, dosyayı
 * özel depoya yazar ve satıcıya bildirir. İkinci adım tekrar çalıştırılabilir.
 */
@Injectable()
export class InvoicesService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly storage: StorageService,
    private readonly providers: EInvoiceProviders,
    private readonly pii: PiiCrypto,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  /**
   * Dönemin faturalarını oluşturur; satıcının o dönem faturası varsa atlanır (tekrar çalıştırma
   * güvenli). Oluşturulanların kimlikleri döner (kesim işine verilir).
   */
  async runPeriod(market: Market, period: string, now = new Date()): Promise<string[]> {
    const config = getMarketConfig(market);
    const { vatRateBps, invoicing } = config.finance;
    if (!isPeriod(period) || !isClosedPeriod(period, now, config.timeZone)) {
      throw new AppException('payment.errors.invoicePeriod', HttpStatus.UNPROCESSABLE_ENTITY);
    }
    const db = this.databases.db(market);
    const t = createTranslator(config.defaultLocale);
    // Doping satırı açıklaması belge dilinde: "Vitrin (7 gün), Acil (7 gün) – <ilan başlığı>".
    const describe = (purchase: { readonly items: unknown; readonly listingTitle: string }) =>
      t('payment.invoice.promotionLine', {
        items: storedItems(purchase.items)
          .map((item) =>
            t('payment.invoice.promotionItem', {
              product: t(`listing.promotions.kinds.${item.kind}.name`),
              days: item.days,
            }),
          )
          .join(', '),
        title: purchase.listingTitle,
      });
    // Abonelik satırı: "Mağaza aboneliği: Galeri (3 ay)".
    const describePlan = (purchase: { readonly plan: string; readonly months: number }) =>
      t('payment.invoice.subscriptionLine', {
        plan: t(`listing.stores.plans.${purchase.plan}.name` as MessageKey),
        months: purchase.months,
      });
    const bySeller = mergeLines(
      await periodCommissions(db, period, config.timeZone, vatRateBps),
      await periodPromotions(db, period, config.timeZone, vatRateBps, describe),
      await periodSubscriptions(db, period, config.timeZone, vatRateBps, describePlan),
    );
    const existing = new Set(
      (
        await db.invoice.findMany({
          where: { period, userId: { in: [...bySeller.keys()] } },
          select: { userId: true },
        })
      ).map((i) => i.userId),
    );
    const year = Number(localDate(now, config.timeZone).slice(0, 4));
    const created: string[] = [];
    for (const [sellerId, lines] of bySeller) {
      if (existing.has(sellerId)) continue;
      const recipient = await this.recipient(db, market, sellerId);
      if (!recipient) continue;
      if (invoicing.recipients === 'BUSINESS' && !recipient.business) continue;
      const id = await this.create(db, market, { sellerId, period, lines, recipient, year });
      if (id) created.push(id);
    }
    return created;
  }

  /** Kesim: PDF + sağlayıcı + depo + bildirim. `PENDING` veya `FAILED` olmayan atlanır. */
  async issue(market: Market, id: string, now = new Date()): Promise<'ISSUED' | 'SKIPPED'> {
    const db = this.databases.db(market);
    const invoice = await db.invoice.findUnique({ where: { id }, include: { lines: true } });
    if (invoice?.status !== 'PENDING' && invoice?.status !== 'FAILED') return 'SKIPPED';
    const issuedAt = invoice.issuedAt ?? now;
    const view = this.view(market, invoice, issuedAt);
    const pdf = await renderInvoicePdf(invoiceDocument(view, createTranslator(view.locale)), {
      createdAt: issuedAt,
    });
    const { ref } = await this.providers.for(market).issue({
      market,
      number: invoice.number,
      issuedAt,
      currency: invoice.currency,
      vatRateBps: invoice.vatRateBps,
      netMinor: invoice.netMinor,
      vatMinor: invoice.vatMinor,
      grossMinor: invoice.grossMinor,
      recipient: { business: invoice.recipientBusiness, ...view.recipient },
      lines: invoice.lines.map((l) => ({
        description: l.description,
        netMinor: l.netMinor,
        vatMinor: l.vatMinor,
        grossMinor: l.grossMinor,
      })),
      pdf,
    });
    const key = `invoices/${market.toLowerCase()}/${invoice.period.slice(0, 4)}/${invoice.number}.pdf`;
    await this.storage.put(key, pdf, PDF_TYPE);
    const updated = await db.invoice.updateMany({
      where: { id, status: { in: ['PENDING', 'FAILED'] } },
      data: { status: 'ISSUED', providerRef: ref, fileKey: key, issuedAt, error: null },
    });
    if (updated.count === 0) return 'SKIPPED';
    await this.notifications.notifySafely(
      { market, userId: invoice.userId },
      {
        type: 'invoiceIssued',
        data: {
          invoiceId: encodeId(market, invoice.id),
          number: invoice.number,
          period: periodLabel(invoice.period),
          amount: {
            amountMinor: Number(invoice.grossMinor),
            currency: invoice.currency as Currency,
          },
        },
      },
    );
    return 'ISSUED';
  }

  async markFailed(market: Market, id: string, error: string): Promise<void> {
    await this.databases.db(market).invoice.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'FAILED', error: error.slice(0, 500) },
    });
  }

  /** Satıcının kendi faturaları (en yeni önce). */
  async listMine(auth: AuthUser, page: number) {
    const rows = await this.databases.db(auth.market).invoice.findMany({
      where: { userId: auth.userId, status: { in: ['ISSUED', 'CANCELLED'] } },
      orderBy: { createdAt: 'desc' },
      skip: page * INVOICE_PAGE_SIZE,
      take: INVOICE_PAGE_SIZE + 1,
    });
    return {
      items: rows.slice(0, INVOICE_PAGE_SIZE).map((r) => this.summary(auth.market, r)),
      hasMore: rows.length > INVOICE_PAGE_SIZE,
    };
  }

  async downloadMine(auth: AuthUser, publicId: string): Promise<{ readonly url: string }> {
    const invoice = await this.find(auth.market, publicId);
    if (invoice.userId !== auth.userId) {
      throw new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
    }
    return { url: await this.link(invoice) };
  }

  /** Personel listesi: durum ve dönem filtresi. */
  async list(market: Market, filter: InvoiceFilter) {
    const rows = await this.databases.db(market).invoice.findMany({
      where: {
        ...(filter.status ? { status: filter.status } : {}),
        ...(filter.period ? { period: filter.period } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { number: 'desc' }],
      skip: filter.page * INVOICE_PAGE_SIZE,
      take: INVOICE_PAGE_SIZE + 1,
    });
    return {
      items: rows.slice(0, INVOICE_PAGE_SIZE).map((r) => ({
        ...this.summary(market, r),
        sellerId: encodeId(market, r.userId),
        recipientName: this.pii.decrypt(market, r.recipientNameEnc),
        business: r.recipientBusiness,
        error: r.status === 'FAILED' ? r.error : null,
        cancelNote: r.cancelNote,
      })),
      hasMore: rows.length > INVOICE_PAGE_SIZE,
    };
  }

  /** Personelin elle dönem çalıştırması (ör. iş kaçtıysa); denetlenir. */
  async runByStaff(market: Market, period: string, actor: AuthUser, meta: RequestMeta) {
    const created = await this.runPeriod(market, period);
    await this.audit.record(this.databases.db(market), market, {
      action: AUDIT_ACTIONS.invoicesRun,
      actorId: actor.userId,
      meta,
      metadata: { actorMarket: actor.market, period, created: created.length },
    });
    return created;
  }

  /** Başarısız faturayı yeniden kesime hazırlar (numara aynı kalır). */
  async retry(market: Market, publicId: string, actor: AuthUser, meta: RequestMeta) {
    const invoice = await this.find(market, publicId);
    if (invoice.status !== 'FAILED') {
      throw new AppException('payment.errors.invoiceNotRetryable', HttpStatus.CONFLICT);
    }
    await this.audit.record(this.databases.db(market), market, {
      action: AUDIT_ACTIONS.invoiceRetried,
      actorId: actor.userId,
      targetId: invoice.id,
      meta,
      metadata: { actorMarket: actor.market, number: invoice.number },
    });
    return invoice.id;
  }

  /**
   * Kesilmiş faturayı sağlayıcıda iptal eder. Numara boşa düşmez; kayıt ve dosya kalır,
   * aynı dönem için yeni fatura otomatik kesilmez.
   */
  async cancel(
    market: Market,
    publicId: string,
    note: string,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const db = this.databases.db(market);
    const invoice = await this.find(market, publicId);
    if (invoice.status !== 'ISSUED' || !invoice.providerRef) {
      throw new AppException('payment.errors.invoiceNotCancellable', HttpStatus.CONFLICT);
    }
    await this.providers.for(market).cancel(invoice.providerRef, note);
    const updated = await db.invoice.updateMany({
      where: { id: invoice.id, status: 'ISSUED' },
      data: {
        status: 'CANCELLED',
        cancelledAt: now,
        cancelledById: actor.userId,
        cancelNote: note,
      },
    });
    if (updated.count === 0) {
      throw new AppException('payment.errors.invoiceNotCancellable', HttpStatus.CONFLICT);
    }
    await this.audit.record(db, market, {
      action: AUDIT_ACTIONS.invoiceCancelled,
      actorId: actor.userId,
      targetId: invoice.id,
      meta,
      metadata: { actorMarket: actor.market, number: invoice.number, note },
    });
  }

  async download(market: Market, publicId: string, actor: AuthUser, meta: RequestMeta) {
    const invoice = await this.find(market, publicId);
    const url = await this.link(invoice);
    await this.audit.record(this.databases.db(market), market, {
      action: AUDIT_ACTIONS.invoiceDownloaded,
      actorId: actor.userId,
      targetId: invoice.id,
      meta,
      metadata: { actorMarket: actor.market, number: invoice.number },
    });
    return { url };
  }

  private async link(invoice: Invoice): Promise<string> {
    if (!invoice.fileKey || (invoice.status !== 'ISSUED' && invoice.status !== 'CANCELLED')) {
      throw new AppException('payment.errors.invoiceNotReady', HttpStatus.CONFLICT);
    }
    return this.storage.createDownload(
      invoice.fileKey,
      INVOICE_DOWNLOAD_SECONDS,
      `${invoice.number}.pdf`,
    );
  }

  private async create(
    db: Database,
    market: Market,
    input: {
      readonly sellerId: string;
      readonly period: string;
      readonly lines: readonly InvoiceLineDraft[];
      readonly recipient: Recipient;
      readonly year: number;
    },
  ): Promise<string | null> {
    const config = getMarketConfig(market);
    const totals = totalsOf(input.lines);
    try {
      return await db.$transaction(async (tx) => {
        const number = await nextInvoiceNumber(tx, config.finance.invoicing.number, input.year);
        const invoice = await tx.invoice.create({
          data: {
            number,
            userId: input.sellerId,
            period: input.period,
            currency: config.currency,
            vatRateBps: config.finance.vatRateBps,
            ...totals,
            locale: config.defaultLocale,
            recipientBusiness: input.recipient.business,
            recipientNameEnc: input.recipient.nameEnc,
            recipientTaxIdEnc: input.recipient.taxIdEnc,
            recipientTaxOffice: input.recipient.taxOffice,
            recipientVatNumber: input.recipient.vatNumber,
            recipientAddressEnc: input.recipient.addressEnc,
            lines: {
              create: input.lines.map((line) => ({
                kind: line.kind,
                orderId: line.kind === 'COMMISSION' ? line.reference : null,
                purchaseId: line.kind === 'COMMISSION' ? null : line.reference,
                description: line.description,
                day: new Date(`${line.day}T00:00:00Z`),
                netMinor: line.netMinor,
                vatMinor: line.vatMinor,
                grossMinor: line.grossMinor,
              })),
            },
          },
          select: { id: true },
        });
        return invoice.id;
      });
    } catch (error) {
      // Aynı dönem eşzamanlı çalıştıysa tekil kısıt: işlem geri alınır, numara da geri döner.
      if ((error as { code?: string }).code === 'P2002') return null;
      throw error;
    }
  }

  /** Kesim anındaki alıcı bilgileri: onaylı kurumsal satıcıda ticari unvan ve vergi no. */
  private async recipient(db: Database, market: Market, userId: string): Promise<Recipient | null> {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: {
        legalNameEnc: true,
        nationalIdEnc: true,
        profile: { select: { displayName: true } },
        business: true,
        taxInfo: { select: { addressEnc: true } },
      },
    });
    if (!user) return null;
    const business = user.business?.status === 'APPROVED' ? user.business : null;
    if (business) {
      const address = [
        business.addressLine,
        business.district,
        [business.postalCode, business.city].filter(Boolean).join(' '),
      ]
        .filter(Boolean)
        .join(', ');
      return {
        business: true,
        nameEnc: this.pii.encrypt(market, business.legalName),
        taxIdEnc: business.taxIdEnc,
        taxOffice: business.taxOffice,
        vatNumber: business.vatNumber,
        addressEnc: this.pii.encrypt(market, address),
      };
    }
    const name = user.legalNameEnc
      ? user.legalNameEnc
      : this.pii.encrypt(market, user.profile?.displayName ?? '');
    const taxAddress = user.taxInfo
      ? formatAddress(JSON.parse(this.pii.decrypt(market, user.taxInfo.addressEnc)) as TaxAddress)
      : null;
    return {
      business: false,
      nameEnc: name,
      taxIdEnc: user.nationalIdEnc,
      taxOffice: null,
      vatNumber: null,
      addressEnc: taxAddress ? this.pii.encrypt(market, taxAddress) : null,
    };
  }

  private view(
    market: Market,
    invoice: Invoice & { readonly lines: readonly InvoiceLine[] },
    issuedAt: Date,
  ): InvoiceView {
    const config = getMarketConfig(market);
    const { issuer } = config.finance.invoicing;
    const open = (value: string | null) => (value ? this.pii.decrypt(market, value) : null);
    return {
      market,
      locale: invoice.locale as Locale,
      timeZone: config.timeZone,
      number: invoice.number,
      issuedAt,
      period: invoice.period,
      currency: invoice.currency as Currency,
      vatRateBps: invoice.vatRateBps,
      netMinor: invoice.netMinor,
      vatMinor: invoice.vatMinor,
      grossMinor: invoice.grossMinor,
      issuer: {
        name: issuer.legalName,
        taxId: issuer.taxId,
        taxOffice: issuer.taxOffice,
        vatNumber: issuer.vatNumber,
        address: [issuer.address, `${issuer.postalCode} ${issuer.city}`.trim(), issuer.country]
          .filter(Boolean)
          .join(', '),
        email: issuer.email,
      },
      recipient: {
        name: open(invoice.recipientNameEnc) ?? '',
        taxId: open(invoice.recipientTaxIdEnc),
        taxOffice: invoice.recipientTaxOffice,
        vatNumber: invoice.recipientVatNumber,
        address: open(invoice.recipientAddressEnc),
      },
      lines: [...invoice.lines]
        .map((l) => ({ ...l, reference: l.orderId ?? l.purchaseId ?? '' }))
        .sort((a, b) => a.day.getTime() - b.day.getTime() || a.reference.localeCompare(b.reference))
        .map((l) => ({
          kind: l.kind,
          reference: l.reference,
          description: l.description,
          day: l.day.toISOString().slice(0, 10),
          netMinor: l.netMinor,
          vatMinor: l.vatMinor,
          grossMinor: l.grossMinor,
        })),
    };
  }

  private async find(market: Market, publicId: string): Promise<Invoice> {
    const decoded = decodeId(publicId);
    const notFound = new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
    if (decoded?.market !== market) throw notFound;
    const invoice = await this.databases
      .db(market)
      .invoice.findUnique({ where: { id: decoded.uuid } });
    if (!invoice) throw notFound;
    return invoice;
  }

  private summary(market: Market, row: Invoice) {
    const money = (amount: bigint) => ({ amountMinor: Number(amount), currency: row.currency });
    return {
      id: encodeId(market, row.id),
      number: row.number,
      period: row.period,
      status: row.status,
      net: money(row.netMinor),
      vat: money(row.vatMinor),
      gross: money(row.grossMinor),
      issuedAt: row.issuedAt?.toISOString() ?? null,
      cancelledAt: row.cancelledAt?.toISOString() ?? null,
    };
  }
}

/** `2027-01` → `01.2027` (bildirim metni). */
export function periodLabel(period: string): string {
  const [year, month] = period.split('-');
  return `${month}.${year}`;
}
