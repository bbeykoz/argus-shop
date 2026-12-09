import type { Prisma, Withdrawal } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';
import { account, ledger, type LedgerLine } from '../ledger/ledger.js';

type Tx = Prisma.TransactionClient | Database;

/**
 * Para çekmenin defter kayıtları (ADR-0034):
 * - `requested`: çekilebilirden "beklemede"ye (ücret varsa komisyona).
 * - `paid`: beklemeden kuruluşun IBAN'a aktardığı tutara.
 * - `reversed`: kuruluş veya personel reddetti; tutar ve ücret çekilebilire geri döner.
 */
export async function postWithdrawal(
  tx: Tx,
  w: Withdrawal,
  stage: 'requested' | 'paid' | 'reversed',
): Promise<void> {
  const fee = w.feeMinor;
  const total = w.amountMinor + fee;
  const lines: LedgerLine[] =
    stage === 'requested'
      ? [
          { account: account.sellerAvailable(w.userId), amountMinor: -total },
          { account: account.sellerPayouts(w.userId), amountMinor: w.amountMinor },
          ...(fee > 0n ? [{ account: account.commission, amountMinor: fee }] : []),
        ]
      : stage === 'paid'
        ? [
            { account: account.sellerPayouts(w.userId), amountMinor: -w.amountMinor },
            { account: account.payoutsSent, amountMinor: w.amountMinor },
          ]
        : [
            { account: account.sellerPayouts(w.userId), amountMinor: -w.amountMinor },
            ...(fee > 0n ? [{ account: account.commission, amountMinor: -fee }] : []),
            { account: account.sellerAvailable(w.userId), amountMinor: total },
          ];
  await ledger.post(tx, {
    kind: `withdrawal.${stage}`,
    idempotencyKey: `withdrawal:${w.id}:${stage}`,
    currency: w.currency,
    lines,
  });
}
