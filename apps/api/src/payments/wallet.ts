import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import type { Prisma } from '../generated/prisma/client.js';
import { account, ledger } from '../ledger/ledger.js';

/**
 * Cüzdandan ödeme öncesi bakiye kontrolü, çağıranın işleminde (doping ADR-0056, mağaza
 * aboneliği ADR-0057). Alt üye işyeri satırı para çekmeyle aynı kilitle kilitlenir
 * (ADR-0034): eş zamanlı çekim ve alım bakiyeyi aşamaz. Yetersizse 409.
 */
export async function reserveWalletBalance(
  tx: Prisma.TransactionClient,
  userId: string,
  amountMinor: bigint,
  now: Date,
): Promise<void> {
  const seller = await tx.subMerchant.findUnique({ where: { userId } });
  if (!seller) throw insufficientBalance();
  await tx.subMerchant.update({ where: { userId }, data: { updatedAt: now } });
  const balance = await ledger.balance(tx, account.sellerAvailable(userId));
  if (balance < amountMinor) throw insufficientBalance();
}

export const insufficientBalance = () =>
  new AppException('payment.errors.insufficientBalance', HttpStatus.CONFLICT);
