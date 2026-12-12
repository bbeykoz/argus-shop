import { Prisma, type PromotionPurchase } from '../generated/prisma/client.js';
import { account, ledger } from '../ledger/ledger.js';
import {
  isPromotionKind,
  latestEnds,
  scheduleItems,
  type PromotionItem,
} from './promotion-plan.js';

type Tx = Prisma.TransactionClient;

/** Satın almada saklanan kalemler (`PromotionPurchase.items`). */
export function storedItems(value: unknown): PromotionItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw: unknown) => {
    const item = raw as { kind?: unknown; days?: unknown; priceMinor?: unknown } | null;
    return item &&
      isPromotionKind(item.kind) &&
      typeof item.days === 'number' &&
      typeof item.priceMinor === 'number'
      ? [{ kind: item.kind, days: item.days, priceMinor: item.priceMinor }]
      : [];
  });
}

/**
 * Ödenen alımı kesinleştirir (ADR-0056), çağıranın işleminde: durum `PAID`, dopingler ilana
 * yazılır (aynı ürün sürüyorsa bitişinden sonra), defter kaydı atılır. Kartla ödemede gelir
 * kuruluştan gelen tahsilattan, cüzdanla ödemede satıcının çekilebilir bakiyesinden yazılır;
 * mağaza kredisiyle alımda defter kaydı yoktur.
 * Alım zaten ödenmişse hiçbir şey yapmaz ve `false` döner (bildirim tekrarı).
 */
export async function fulfillPurchase(
  tx: Tx,
  purchase: PromotionPurchase,
  now: Date,
  providerRef?: string,
): Promise<boolean> {
  const { count } = await tx.promotionPurchase.updateMany({
    where: { id: purchase.id, status: { not: 'PAID' } },
    data: {
      status: 'PAID',
      paidAt: now,
      failureCode: null,
      ...(providerRef ? { providerRef } : {}),
    },
  });
  if (count === 0) return false;

  // İlan satırı kilidi: aynı ilana eş zamanlı iki alım bitişleri üst üste yazamaz.
  const locked = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT "id" FROM "Listing" WHERE "id" = ${purchase.listingId}::uuid FOR UPDATE`);
  // Taslak dışında ilan silinmez; yine de silinmişse ödeme kaydı kalır (iade yok, ADR-0056).
  if (locked.length > 0) {
    const current = await tx.listingPromotion.findMany({
      where: { listingId: purchase.listingId, endsAt: { gt: now } },
      select: { kind: true, endsAt: true },
    });
    const scheduled = scheduleItems(storedItems(purchase.items), latestEnds(current, now), now);
    await tx.listingPromotion.createMany({
      data: scheduled.map((item) => ({
        listingId: purchase.listingId,
        purchaseId: purchase.id,
        kind: item.kind,
        days: item.days,
        priceMinor: BigInt(item.priceMinor),
        startsAt: item.startsAt,
        endsAt: item.endsAt,
      })),
    });
  }

  // Krediyle alımda para hareketi yok: kredi abonelik ücretinin içinde tahsil edildi (ADR-0058).
  if (purchase.method === 'CREDIT') return true;
  const source =
    purchase.method === 'WALLET' ? account.sellerAvailable(purchase.userId) : account.buyerPayments;
  await ledger.post(tx, {
    kind: `promotion.${purchase.method.toLowerCase()}`,
    idempotencyKey: `promotion:${purchase.id}:paid`,
    currency: purchase.currency,
    lines: [
      { account: source, amountMinor: -purchase.amountMinor },
      { account: account.promotionRevenue, amountMinor: purchase.amountMinor },
    ],
  });
  return true;
}
