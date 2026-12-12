import { getMarketConfig } from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import { Prisma, type ListingStatus } from '../generated/prisma/client.js';
import { quotaLimit } from '../stores/store-plan.js';

/** Kotayı dolduran durumlar: yayında, incelemede ve siparişte (ADR-0057). */
export const QUOTA_STATUSES: readonly ListingStatus[] = ['ACTIVE', 'PENDING_REVIEW', 'RESERVED'];

/** Kategorinin kök kategorisi (yolun ilk öğesi); kategori yoksa `null`. */
export async function rootCategory(
  tx: Prisma.TransactionClient,
  categoryId: string,
): Promise<{ readonly id: string; readonly key: string } | null> {
  const category = await tx.category.findUnique({
    where: { id: categoryId },
    select: { path: true },
  });
  const rootId = category?.path.split('/')[1];
  if (!rootId) return null;
  return tx.category.findUnique({ where: { id: rootId }, select: { id: true, key: true } });
}

/**
 * Kök kategori kotası (ADR-0057): ilan yayına gönderilirken, yeniden etkinleştirilirken veya
 * yenilenirken çağıranın işleminde denetlenir. Satıcı satırı kilitlenir; eş zamanlı iki yayın
 * kotayı aşamaz. İlanın kendisi sayılmaz. Kota düşünce (abonelik bitti) fazladaki ilanlar
 * süreleri dolana kadar yayında kalır; ancak sınırın altına inene kadar yeni yayın ve yenileme
 * yapılamaz.
 */
export async function assertListingQuota(
  tx: Prisma.TransactionClient,
  market: Market,
  listing: { readonly id: string; readonly sellerId: string; readonly categoryId: string },
  now: Date,
): Promise<void> {
  const { stores } = getMarketConfig(market);
  const root = await rootCategory(tx, listing.categoryId);
  if (!root || stores.freeQuotas[root.key] === undefined) return;
  const rootId = root.id;

  await tx.$queryRaw(Prisma.sql`
    SELECT "id" FROM "User" WHERE "id" = ${listing.sellerId}::uuid FOR UPDATE`);
  const subscriptions = await tx.storeSubscription.findMany({
    where: { userId: listing.sellerId, cancelledAt: null, endsAt: { gt: now } },
    select: { plan: true },
  });
  const limit = quotaLimit(
    stores,
    root.key,
    subscriptions.map((s) => s.plan),
  );
  if (limit === null) return;
  const categories = await tx.category.findMany({
    where: { path: { startsWith: `/${rootId}/` } },
    select: { id: true },
  });
  const used = await tx.listing.count({
    where: {
      sellerId: listing.sellerId,
      id: { not: listing.id },
      status: { in: [...QUOTA_STATUSES] },
      categoryId: { in: categories.map((c) => c.id) },
    },
  });
  if (used >= limit) {
    throw new AppException('listing.errors.quotaExceeded', HttpStatus.CONFLICT, {
      values: { limit },
    });
  }
}
