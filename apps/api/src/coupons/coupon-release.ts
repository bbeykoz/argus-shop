import type { OrderStatus, Prisma } from '../generated/prisma/client.js';

/** Paranın alıcıya tümüyle döndüğü (veya hiç çekilmediği) son durumlar. */
export const RETURNED_STATUSES: readonly OrderStatus[] = ['CANCELLED', 'REFUNDED'];

const DAY = 86_400_000;

/**
 * Siparişi iptal veya iade olan kuponun hakkını geri verir (ADR-0119). Sepette bir hak birden çok
 * siparişi kapsar: hepsi kapanmadan hak dönmez. Kişiye özel kupon beklerken dolmasın diye en az
 * `returnDays` gün daha uzar. Hak satırı kilitlenir; aynı anda iptal olan iki sipariş birbirini
 * bekler ve ikincisi birincinin sonucunu görür.
 */
export async function releaseCoupon(
  tx: Prisma.TransactionClient,
  redemptionId: string,
  now: Date,
  returnDays: number,
): Promise<boolean> {
  await tx.$queryRaw`SELECT "id" FROM "CouponRedemption" WHERE "id" = ${redemptionId}::uuid FOR UPDATE`;
  const open = await tx.order.count({
    where: { couponRedemptionId: redemptionId, status: { notIn: [...RETURNED_STATUSES] } },
  });
  if (open > 0) return false;
  const { count } = await tx.couponRedemption.updateMany({
    where: { id: redemptionId, status: 'ACTIVE' },
    data: { status: 'RELEASED', releasedAt: now },
  });
  if (count === 0) return false;
  const endsAt = new Date(now.getTime() + returnDays * DAY);
  await tx.coupon.updateMany({
    where: {
      redemptions: { some: { id: redemptionId } },
      ownerId: { not: null },
      endsAt: { lt: endsAt },
    },
    data: { endsAt },
  });
  return true;
}
