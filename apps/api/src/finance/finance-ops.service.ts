import { decodeId, encodeId, type Market } from '@argus/types';
import { HttpStatus, Injectable } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AUDIT_ACTIONS, type AuthUser } from '../auth/auth.types.js';
import { AppException } from '../common/app.exception.js';
import type { RequestMeta } from '../common/request-meta.js';
import type { WithdrawalStatus } from '../generated/prisma/client.js';
import { DatabaseRouter } from '../infra/database-router.js';
import { maskIban } from '../kyc/bank-accounts.service.js';
import { PaymentCommandsQueue } from '../payments/payment-commands.queue.js';
import { WithdrawalsService } from '../payments/withdrawals.service.js';

export const FINANCE_PAGE_SIZE = 50;
const DAY_MS = 86_400_000;

export type WithdrawalView = Extract<WithdrawalStatus, 'REVIEW' | 'PENDING' | 'FAILED'>;
export const WITHDRAWAL_VIEWS: readonly WithdrawalView[] = ['REVIEW', 'PENDING', 'FAILED'];
export type CommandView = 'FAILED' | 'RESOLVED';
export type IssueView = 'open' | 'resolved';

const money = (amountMinor: bigint | null, currency: string) =>
  amountMinor === null ? null : { amountMinor: Number(amountMinor), currency };
const notFound = () => new AppException('common.errors.notFound', HttpStatus.NOT_FOUND);
const conflict = () => new AppException('payment.errors.invalidTransition', HttpStatus.CONFLICT);

type CommandTx = {
  paymentCommand: {
    findUnique(args: { where: { id: string }; select: { id: true } }): Promise<unknown>;
  };
};

/** Koşullu güncelleme bir şey değiştirmediyse: komut yoksa 404, durumu uygun değilse 409. */
async function missingOr(tx: CommandTx, id: string): Promise<AppException> {
  const exists = await tx.paymentCommand.findUnique({ where: { id }, select: { id: true } });
  return exists ? conflict() : notFound();
}

/** Kimlik: herkese açık biçim (`tr_<uuid>`), yalnızca bu market. */
function uuidOf(market: Market, publicId: string): string {
  const decoded = decodeId(publicId);
  if (decoded?.market !== market) throw notFound();
  return decoded.uuid;
}

/**
 * Finans işlemleri (FINANCE, Faz 8b, ADR-0053): çekim onayı, başarısız kuruluş komutları ve
 * mutabakat farkları. Her karar denetim kaydına yazılır.
 */
@Injectable()
export class FinanceOpsService {
  constructor(
    private readonly databases: DatabaseRouter,
    private readonly withdrawals: WithdrawalsService,
    private readonly queue: PaymentCommandsQueue,
    private readonly audit: AuditService,
  ) {}

  // --- Çekimler --------------------------------------------------------------------------------

  /**
   * Çekim kuyruğu: satıcı (ad, hesap yaşı, doğrulama seviyesi), maskeli IBAN, tutar. İncelemede
   * ve işlenen en eskiden; başarısızlar en yeniden.
   */
  async withdrawalQueue(market: Market, status: WithdrawalView, page: number, now = new Date()) {
    const db = this.databases.db(market);
    const rows = await db.withdrawal.findMany({
      where: { status },
      orderBy: status === 'FAILED' ? [{ updatedAt: 'desc' }] : [{ createdAt: 'asc' }],
      skip: page * FINANCE_PAGE_SIZE,
      take: FINANCE_PAGE_SIZE + 1,
      include: {
        user: {
          select: {
            id: true,
            createdAt: true,
            kycLevel: true,
            status: true,
            profile: { select: { displayName: true } },
          },
        },
      },
    });
    const accounts = await db.bankAccount.findMany({
      where: { id: { in: rows.map((w) => w.bankAccountId) } },
      select: { id: true, country: true, last4: true },
    });
    const ibans = new Map(accounts.map((a) => [a.id, maskIban(a.country, a.last4)]));
    return {
      items: rows.slice(0, FINANCE_PAGE_SIZE).map((w) => ({
        id: encodeId(market, w.id),
        status: w.status,
        amount: money(w.amountMinor, w.currency)!,
        fee: money(w.feeMinor, w.currency)!,
        iban: ibans.get(w.bankAccountId) ?? null,
        attempts: w.attempts,
        lastError: w.lastError,
        reviewNote: w.reviewNote,
        createdAt: w.createdAt.toISOString(),
        updatedAt: w.updatedAt.toISOString(),
        seller: {
          id: w.user.id,
          displayName: w.user.profile?.displayName ?? null,
          status: w.user.status,
          kycLevel: w.user.kycLevel,
          accountAgeDays: Math.max(
            0,
            Math.floor((now.getTime() - w.user.createdAt.getTime()) / DAY_MS),
          ),
        },
      })),
      hasMore: rows.length > FINANCE_PAGE_SIZE,
    };
  }

  async approveWithdrawal(market: Market, publicId: string, actor: AuthUser, meta: RequestMeta) {
    const id = uuidOf(market, publicId);
    const result = await this.withdrawals.approve(market, publicId, actor.userId);
    await this.audit.record(this.databases.db(market), market, {
      action: AUDIT_ACTIONS.withdrawalApproved,
      actorId: actor.userId,
      targetId: id,
      meta,
      metadata: { actorMarket: actor.market, amount: result.amount },
    });
    return result;
  }

  async rejectWithdrawal(
    market: Market,
    publicId: string,
    note: string,
    actor: AuthUser,
    meta: RequestMeta,
  ) {
    const id = uuidOf(market, publicId);
    const result = await this.withdrawals.reject(market, publicId, actor.userId, note);
    await this.audit.record(this.databases.db(market), market, {
      action: AUDIT_ACTIONS.withdrawalRejected,
      actorId: actor.userId,
      targetId: id,
      meta,
      metadata: { actorMarket: actor.market, amount: result.amount },
    });
    return result;
  }

  // --- Kuruluş komutları -----------------------------------------------------------------------

  /** Başarısız komutlar (en yeni önce) veya elle çözülenler (en yeni çözüm önce). */
  async commands(market: Market, view: CommandView, page: number) {
    const rows = await this.databases.db(market).paymentCommand.findMany({
      where:
        view === 'FAILED' ? { status: 'FAILED' } : { status: 'DONE', resolvedAt: { not: null } },
      orderBy: view === 'FAILED' ? [{ updatedAt: 'desc' }] : [{ resolvedAt: 'desc' }],
      skip: page * FINANCE_PAGE_SIZE,
      take: FINANCE_PAGE_SIZE + 1,
    });
    return {
      items: rows.slice(0, FINANCE_PAGE_SIZE).map((c) => ({
        id: encodeId(market, c.id),
        orderId: encodeId(market, c.orderId),
        type: c.type,
        status: c.status,
        amount: money(c.amountMinor, c.currency)!,
        attempts: c.attempts,
        lastError: c.lastError,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
        resolvedAt: c.resolvedAt?.toISOString() ?? null,
        resolutionNote: c.resolutionNote,
      })),
      hasMore: rows.length > FINANCE_PAGE_SIZE,
    };
  }

  /**
   * Yeniden dene: yalnızca başarısız komut, koşullu güncellemeyle bekleyene döner ve kuyruğa
   * girer. Komut kimliği kuruluşta tekrar anahtarıdır; işlem iki kez uygulanmaz.
   */
  async retryCommand(market: Market, publicId: string, actor: AuthUser, meta: RequestMeta) {
    const id = uuidOf(market, publicId);
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      const { count } = await tx.paymentCommand.updateMany({
        where: { id, status: 'FAILED' },
        data: { status: 'PENDING', attempts: 0, lastError: null },
      });
      if (count === 0) throw await missingOr(tx, id);
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.paymentCommandRetried,
        actorId: actor.userId,
        targetId: id,
        meta,
        metadata: { actorMarket: actor.market },
      });
    });
    await this.queue.enqueue(market, id);
  }

  /**
   * Elle çözüldü: işlem kuruluş panelinde yapıldı. Komut DONE olur (mutabakat kuruluş raporuyla
   * eşleşir); defter kaydı durum geçişinde yazıldığından burada defter hareketi yoktur.
   */
  async resolveCommand(
    market: Market,
    publicId: string,
    note: string,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const id = uuidOf(market, publicId);
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      const { count } = await tx.paymentCommand.updateMany({
        where: { id, status: 'FAILED' },
        data: { status: 'DONE', resolvedAt: now, resolvedById: actor.userId, resolutionNote: note },
      });
      if (count === 0) throw await missingOr(tx, id);
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.paymentCommandResolved,
        actorId: actor.userId,
        targetId: id,
        meta,
        metadata: { actorMarket: actor.market },
      });
    });
  }

  // --- Mutabakat -------------------------------------------------------------------------------

  async issues(market: Market, view: IssueView, page: number) {
    const rows = await this.databases.db(market).reconciliationIssue.findMany({
      where: { resolvedAt: view === 'open' ? null : { not: null } },
      orderBy: view === 'open' ? [{ createdAt: 'desc' }] : [{ resolvedAt: 'desc' }],
      skip: page * FINANCE_PAGE_SIZE,
      take: FINANCE_PAGE_SIZE + 1,
      include: { run: { select: { day: true } } },
    });
    return {
      items: rows.slice(0, FINANCE_PAGE_SIZE).map((r) => ({
        id: encodeId(market, r.id),
        day: r.run.day.toISOString().slice(0, 10),
        kind: r.kind,
        entity: r.entity,
        reference: r.reference,
        expected: money(r.expectedMinor, r.currency),
        actual: money(r.actualMinor, r.currency),
        createdAt: r.createdAt.toISOString(),
        resolvedAt: r.resolvedAt?.toISOString() ?? null,
        resolutionNote: r.resolutionNote,
      })),
      hasMore: rows.length > FINANCE_PAGE_SIZE,
    };
  }

  async resolveIssue(
    market: Market,
    publicId: string,
    note: string,
    actor: AuthUser,
    meta: RequestMeta,
    now = new Date(),
  ) {
    const id = uuidOf(market, publicId);
    const db = this.databases.db(market);
    await db.$transaction(async (tx) => {
      const { count } = await tx.reconciliationIssue.updateMany({
        where: { id, resolvedAt: null },
        data: { resolvedAt: now, resolvedById: actor.userId, resolutionNote: note },
      });
      if (count === 0) {
        const exists = await tx.reconciliationIssue.findUnique({
          where: { id },
          select: { id: true },
        });
        throw exists ? conflict() : notFound();
      }
      await this.audit.record(tx, market, {
        action: AUDIT_ACTIONS.reconciliationResolved,
        actorId: actor.userId,
        targetId: id,
        meta,
        metadata: { actorMarket: actor.market },
      });
    });
  }
}
