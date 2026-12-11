import type { LedgerAccountType, Prisma } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';

type Tx = Prisma.TransactionClient | Database;

/**
 * Defter hesabı başvurusu. Sistem hesapları market başına tektir (`escrow`); kullanıcı hesapları
 * kullanıcı başınadır (`seller_available:<userId>`). Hesap ilk kayıtta oluşturulur.
 */
export interface AccountRef {
  readonly type: LedgerAccountType;
  readonly userId?: string;
}

const SYSTEM_CODES: Partial<Record<LedgerAccountType, string>> = {
  BUYER_PAYMENTS: 'buyer_payments',
  ESCROW: 'escrow',
  PLATFORM_COMMISSION: 'platform_commission',
  SHIPPING: 'shipping',
  REFUNDS: 'refunds',
  COD_COURIER: 'cod_courier',
  PAYOUTS_SENT: 'payouts_sent',
  PROMOTION_REVENUE: 'promotion_revenue',
  SUBSCRIPTION_REVENUE: 'subscription_revenue',
};
const USER_CODES: Partial<Record<LedgerAccountType, string>> = {
  SELLER_AVAILABLE: 'seller_available',
  SELLER_PAYOUTS: 'seller_payouts',
};

export function accountCode(ref: AccountRef): string {
  const system = SYSTEM_CODES[ref.type];
  if (system) {
    if (ref.userId) throw new RangeError(`${ref.type} kullanıcıya bağlı olamaz`);
    return system;
  }
  const prefix = USER_CODES[ref.type];
  if (!prefix || !ref.userId) throw new RangeError(`${ref.type} için kullanıcı gerekli`);
  return `${prefix}:${ref.userId}`;
}

export const account = {
  buyerPayments: { type: 'BUYER_PAYMENTS' },
  escrow: { type: 'ESCROW' },
  commission: { type: 'PLATFORM_COMMISSION' },
  shipping: { type: 'SHIPPING' },
  refunds: { type: 'REFUNDS' },
  codCourier: { type: 'COD_COURIER' },
  payoutsSent: { type: 'PAYOUTS_SENT' },
  promotionRevenue: { type: 'PROMOTION_REVENUE' },
  subscriptionRevenue: { type: 'SUBSCRIPTION_REVENUE' },
  sellerAvailable: (userId: string): AccountRef => ({ type: 'SELLER_AVAILABLE', userId }),
  sellerPayouts: (userId: string): AccountRef => ({ type: 'SELLER_PAYOUTS', userId }),
} as const satisfies Record<string, AccountRef | ((userId: string) => AccountRef)>;

export interface LedgerLine {
  readonly account: AccountRef;
  /** Hesap bakiyesindeki değişim (alt birim): artı artış, eksi azalış. Satırların toplamı sıfır. */
  readonly amountMinor: bigint;
}

export interface LedgerEntryInput {
  readonly kind: string;
  /** Aynı anahtarla ikinci kayıt yazılmaz (tekrar çalıştırılabilir). */
  readonly idempotencyKey: string;
  readonly currency: string;
  readonly orderId?: string;
  readonly lines: readonly LedgerLine[];
}

export class LedgerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LedgerError';
  }
}

/**
 * Çift kayıtlı defter (ADR-0030). Kayıtlar değiştirilemez; bakiye saklanmaz, satırların
 * toplamıdır. Denge ve değiştirilemezlik veritabanında tetikleyiciyle de denetlenir; burada
 * erken ve anlaşılır hata için ayrıca denetlenir.
 */
export const ledger = {
  /** Kaydı yazar; aynı anahtar daha önce yazıldıysa hiçbir şey yapmaz ve `false` döner. */
  async post(tx: Tx, input: LedgerEntryInput): Promise<boolean> {
    const lines = input.lines.filter((l) => l.amountMinor !== 0n);
    if (lines.length < 2) throw new LedgerError(`${input.kind}: en az iki satır gerekli`);
    const total = lines.reduce((sum, l) => sum + l.amountMinor, 0n);
    if (total !== 0n) throw new LedgerError(`${input.kind}: kayıt dengesiz (${total})`);
    const existing = await tx.journalEntry.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) return false;

    const accounts = new Map<string, string>();
    for (const line of lines) {
      const code = accountCode(line.account);
      if (accounts.has(code)) continue;
      const row = await tx.ledgerAccount.upsert({
        where: { code },
        create: {
          code,
          type: line.account.type,
          currency: input.currency,
          userId: line.account.userId ?? null,
        },
        update: {},
      });
      if (row.currency !== input.currency) {
        throw new LedgerError(`${code}: hesap ${row.currency}, kayıt ${input.currency}`);
      }
      accounts.set(code, row.id);
    }
    const entry = await tx.journalEntry.create({
      data: {
        kind: input.kind,
        idempotencyKey: input.idempotencyKey,
        orderId: input.orderId ?? null,
      },
    });
    await tx.posting.createMany({
      data: lines.map((l) => ({
        entryId: entry.id,
        accountId: accounts.get(accountCode(l.account))!,
        amountMinor: l.amountMinor,
        currency: input.currency,
      })),
    });
    return true;
  },

  /** Hesap bakiyesi; hesap yoksa sıfır. */
  async balance(tx: Tx, ref: AccountRef): Promise<bigint> {
    const row = await tx.ledgerAccount.findUnique({ where: { code: accountCode(ref) } });
    if (!row) return 0n;
    const result = await tx.posting.aggregate({
      where: { accountId: row.id },
      _sum: { amountMinor: true },
    });
    return result._sum.amountMinor ?? 0n;
  },

  /** Bütün kayıtların toplamı: her zaman sıfır olmalı (mutabakat ve test denetimi). */
  async trialBalance(tx: Tx): Promise<bigint> {
    const result = await tx.posting.aggregate({ _sum: { amountMinor: true } });
    return result._sum.amountMinor ?? 0n;
  },
};
