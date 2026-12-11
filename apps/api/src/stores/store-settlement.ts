import { Prisma, type StorePurchase } from '../generated/prisma/client.js';
import { account, ledger } from '../ledger/ledger.js';
import { extendPeriod } from './store-plan.js';

type Tx = Prisma.TransactionClient;

/**
 * Ödenen abonelik alımını kesinleştirir (ADR-0057), çağıranın işleminde: durum `PAID`, plan
 * aboneliği etkinse bitişinden, değilse şimdiden alım süresi kadar uzar; hatırlatma ve yenileme
 * işaretleri sıfırlanır; defter kaydı atılır. Alım zaten ödenmişse hiçbir şey yapmaz ve `false`
 * döner (bildirim tekrarı). Arama dizini tetikleyiciyle güncellenir.
 */
export async function fulfillStorePurchase(
  tx: Tx,
  purchase: StorePurchase,
  now: Date,
  providerRef?: string,
): Promise<boolean> {
  const { count } = await tx.storePurchase.updateMany({
    where: { id: purchase.id, status: { not: 'PAID' } },
    data: {
      status: 'PAID',
      paidAt: now,
      failureCode: null,
      ...(providerRef ? { providerRef } : {}),
    },
  });
  if (count === 0) return false;

  const key = { userId_plan: { userId: purchase.userId, plan: purchase.plan } };
  // Satır yoksa açılır, sonra kilitlenir: eş zamanlı iki alım (kart bildirimi ve yenileme işi)
  // süreyi üst üste yazamaz.
  await tx.storeSubscription.upsert({
    where: key,
    create: {
      userId: purchase.userId,
      plan: purchase.plan,
      startsAt: now,
      endsAt: now,
      renewMonths: purchase.months,
    },
    update: {},
  });
  await tx.$queryRaw(Prisma.sql`
    SELECT "id" FROM "StoreSubscription"
    WHERE "userId" = ${purchase.userId}::uuid AND "plan" = ${purchase.plan} FOR UPDATE`);
  const current = await tx.storeSubscription.findUniqueOrThrow({ where: key });
  await tx.storeSubscription.update({
    where: key,
    data: {
      ...extendPeriod(current, purchase.months, now),
      renewMonths: purchase.months,
      cancelledAt: null,
      reminderSentAt: null,
      renewalFailedAt: null,
      expiredNotifiedAt: null,
    },
  });

  const source =
    purchase.method === 'WALLET' ? account.sellerAvailable(purchase.userId) : account.buyerPayments;
  await ledger.post(tx, {
    kind: `subscription.${purchase.method.toLowerCase()}`,
    idempotencyKey: `storePurchase:${purchase.id}:paid`,
    currency: purchase.currency,
    lines: [
      { account: source, amountMinor: -purchase.amountMinor },
      { account: account.subscriptionRevenue, amountMinor: purchase.amountMinor },
    ],
  });
  return true;
}
