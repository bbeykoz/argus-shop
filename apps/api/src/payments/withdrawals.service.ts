import { getMarketConfig } from '@argus/config';
import type { MessageKey } from '@argus/i18n';
import { decodeId, encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { OrderStatus, Withdrawal, WithdrawalStatus } from '../generated/prisma/client.js';
import { taxInfoState } from '../finance-reports/dac7.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { account, accountCode, ledger } from '../ledger/ledger.js';
import { idempotent, requestHash } from '../orders/idempotency.js';
import { OrderNotifier } from '../orders/order-notifier.service.js';
import { PaymentCommandsQueue } from './payment-commands.queue.js';
import { postWithdrawal } from './withdrawal-ledger.js';

/** Satıcıya geçecek ama henüz tamamlanmamış sipariş durumları (emanette). */
const IN_ESCROW: OrderStatus[] = ['PAID', 'SHIPPED', 'DELIVERED', 'REFUND_REQUESTED', 'DISPUTED'];
const OPEN: WithdrawalStatus[] = ['REVIEW', 'PENDING'];
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,120}$/;
export const WALLET_PAGE = 20;

const conflict = (key: MessageKey) => new AppException(key, HttpStatus.CONFLICT);
const notFound = () => new AppException('payment.errors.withdrawalNotFound', HttpStatus.NOT_FOUND);
const money = (amountMinor: bigint, currency: string) => ({
  amountMinor: Number(amountMinor),
  currency,
});

/**
 * Satıcı cüzdanı ve para çekme (Faz 5e, ADR-0034). Bakiye saklanmaz, defterden hesaplanır.
 * Çekim talebi tutarı aynı işlemde "beklemede"ye alır; aktarım kuyrukta kuruluşa gider.
 */
@Injectable()
export class WithdrawalsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly queue: PaymentCommandsQueue,
    private readonly notifier: OrderNotifier,
  ) {}

  /** Çekilebilir, blokede (emanetteki siparişler), beklemede (işlenen çekimler) ve borç. */
  async wallet(auth: AuthUser) {
    const market = auth.market;
    const db = this.databases.db(market);
    const config = getMarketConfig(market);
    const [available, pending, escrow, seller] = await Promise.all([
      ledger.balance(db, account.sellerAvailable(auth.userId)),
      ledger.balance(db, account.sellerPayouts(auth.userId)),
      db.order.aggregate({
        where: {
          sellerId: auth.userId,
          fulfillment: { not: 'CASH_ON_DELIVERY' },
          // Hesap satışında tamamlanan siparişin kazancı da bekleme süresince emanette.
          OR: [
            { status: { in: IN_ESCROW } },
            { status: 'COMPLETED', payoutReleaseAt: { not: null }, payoutReleasedAt: null },
          ],
        },
        _sum: { sellerNetMinor: true },
      }),
      db.subMerchant.findUnique({ where: { userId: auth.userId } }),
    ]);
    const currency = config.currency;
    return {
      available: money(available > 0n ? available : 0n, currency),
      /** Kapıda ödeme komisyon borcu (sonraki satışlardan mahsup edilir). */
      debt: money(available < 0n ? -available : 0n, currency),
      blocked: money(escrow._sum.sellerNetMinor ?? 0n, currency),
      pending: money(pending, currency),
      minWithdrawal: money(BigInt(config.payments.payouts.minMinor), currency),
      fee: money(BigInt(config.payments.payouts.feeMinor), currency),
      payoutReady: seller?.status === 'ACTIVE' && seller.bankAccountId !== null,
    };
  }

  /** Cüzdan hareketleri (çekilebilir bakiye hesabı), yeniden eskiye. */
  async transactions(auth: AuthUser, cursor?: string) {
    const db = this.databases.db(auth.market);
    const row = await db.ledgerAccount.findUnique({
      where: { code: accountCode(account.sellerAvailable(auth.userId)) },
    });
    if (!row) return { items: [], nextCursor: null };
    const postings = await db.posting.findMany({
      where: { accountId: row.id },
      orderBy: { id: 'desc' },
      take: WALLET_PAGE + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const page = postings.slice(0, WALLET_PAGE);
    const entries = await db.journalEntry.findMany({
      where: { id: { in: page.map((p) => p.entryId) } },
    });
    const byId = new Map(entries.map((e) => [e.id, e]));
    const orders = await db.order.findMany({
      where: { id: { in: entries.flatMap((e) => e.orderId ?? []) } },
      select: { id: true, listingTitle: true },
    });
    const titles = new Map(orders.map((o) => [o.id, o.listingTitle]));
    return {
      items: page.map((p) => {
        const entry = byId.get(p.entryId);
        return {
          id: p.id,
          kind: entry?.kind ?? '',
          amount: money(p.amountMinor, p.currency),
          orderId: entry?.orderId ? encodeId(auth.market, entry.orderId) : null,
          /** Hareketin siparişindeki ürün; siparişsiz harekette (para çekme) yok. */
          title: titles.get(entry?.orderId ?? '') ?? null,
          createdAt: entry?.createdAt.toISOString() ?? null,
        };
      }),
      nextCursor: postings.length > WALLET_PAGE ? (page.at(-1)?.id ?? null) : null,
    };
  }

  /**
   * Çekim talebi (`Idempotency-Key` zorunlu). Aynı anda tek açık talep; bakiye kontrolü satıcı
   * kaydı satırı kilitlenerek yapılır (eş zamanlı iki talep bakiyeyi aşamaz).
   */
  async request(
    auth: AuthUser,
    key: string | undefined,
    input: { amountMinor: number },
    now = new Date(),
  ) {
    if (!key || !IDEMPOTENCY_KEY.test(key)) {
      throw new AppException('payment.errors.idempotencyKeyRequired', HttpStatus.BAD_REQUEST);
    }
    const market = auth.market;
    const db = this.databases.db(market);
    const config = getMarketConfig(market);
    const rules = config.payments.payouts;
    return idempotent(db, `withdrawal:${auth.userId}`, key, requestHash(input), async () => {
      if (input.amountMinor < rules.minMinor) throw conflict('payment.errors.withdrawalTooSmall');
      const seller = await db.subMerchant.findUnique({ where: { userId: auth.userId } });
      if (seller?.status !== 'ACTIVE' || !seller.providerRef || !seller.bankAccountId) {
        throw conflict('payment.errors.sellerNotReady');
      }
      // DAC7 (ADR-0054): toplama eşiğini geçen bireysel AB satıcısı vergi bilgisini vermeden
      // para çekemez; bakiyesi korunur.
      const tax = await taxInfoState(db, market, auth.userId, now);
      if (tax.required && !tax.completed) throw conflict('payment.errors.taxInfoRequired');
      const amount = BigInt(input.amountMinor);
      const fee = BigInt(rules.feeMinor);
      const withdrawal = await db.$transaction(async (tx) => {
        // Satır kilidi: aynı satıcının eş zamanlı talepleri sırayla işlenir.
        await tx.subMerchant.update({ where: { userId: auth.userId }, data: { updatedAt: now } });
        const open = await tx.withdrawal.count({
          where: { userId: auth.userId, status: { in: OPEN } },
        });
        if (open > 0) throw conflict('payment.errors.withdrawalOpen');
        const balance = await ledger.balance(tx, account.sellerAvailable(auth.userId));
        if (balance < amount + fee) throw conflict('payment.errors.insufficientBalance');
        const paidBefore = await tx.withdrawal.count({
          where: { userId: auth.userId, status: 'PAID' },
        });
        const review =
          amount > BigInt(rules.reviewAboveMinor) || (rules.reviewFirst && paidBefore === 0);
        const row = await tx.withdrawal.create({
          data: {
            userId: auth.userId,
            amountMinor: amount,
            feeMinor: fee,
            currency: config.currency,
            status: review ? 'REVIEW' : 'PENDING',
            bankAccountId: seller.bankAccountId!,
          },
        });
        await postWithdrawal(tx, row, 'requested');
        return row;
      });
      if (withdrawal.status === 'PENDING') await this.queue.enqueuePayout(market, withdrawal.id);
      return this.view(market, withdrawal);
    });
  }

  async list(auth: AuthUser) {
    const rows = await this.databases.db(auth.market).withdrawal.findMany({
      where: { userId: auth.userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { items: rows.map((w) => this.view(auth.market, w)) };
  }

  // --- Personel (ADR-0034): büyük tutar ve ilk çekim onayı -------------------------------

  async reviewQueue(market: Market, status: WithdrawalStatus = 'REVIEW') {
    const rows = await this.databases.db(market).withdrawal.findMany({
      where: { status },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    return {
      items: rows.map((w) => ({ ...this.view(market, w), userId: encodeId(market, w.userId) })),
    };
  }

  async approve(market: Market, publicId: string, staffId: string, now = new Date()) {
    const w = await this.find(market, publicId);
    const { count } = await this.databases.db(market).withdrawal.updateMany({
      where: { id: w.id, status: 'REVIEW' },
      data: { status: 'PENDING', reviewedBy: staffId, reviewedAt: now },
    });
    if (count === 0) throw conflict('payment.errors.invalidTransition');
    await this.queue.enqueuePayout(market, w.id);
    return this.view(market, await this.find(market, publicId));
  }

  async reject(market: Market, publicId: string, staffId: string, note: string, now = new Date()) {
    const w = await this.find(market, publicId);
    await this.databases.db(market).$transaction(async (tx) => {
      const { count } = await tx.withdrawal.updateMany({
        where: { id: w.id, status: 'REVIEW' },
        data: { status: 'REJECTED', reviewedBy: staffId, reviewedAt: now, reviewNote: note },
      });
      if (count === 0) throw conflict('payment.errors.invalidTransition');
      await postWithdrawal(tx, w, 'reversed');
    });
    await this.notifier.withdrawal(market, w, 'returned');
    return this.view(market, await this.find(market, publicId));
  }

  private async find(market: Market, publicId: string): Promise<Withdrawal> {
    const decoded = decodeId(publicId);
    if (decoded?.market !== market) throw notFound();
    const row = await this.databases
      .db(market)
      .withdrawal.findUnique({ where: { id: decoded.uuid } });
    if (!row) throw notFound();
    return row;
  }

  private view(market: Market, w: Withdrawal) {
    return {
      id: encodeId(market, w.id),
      amount: money(w.amountMinor, w.currency),
      fee: money(w.feeMinor, w.currency),
      status: w.status,
      createdAt: w.createdAt.toISOString(),
      paidAt: w.paidAt?.toISOString() ?? null,
    };
  }
}
