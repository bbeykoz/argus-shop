import { getMarketConfig, type ParcelSize } from '@argus/config';
import type { Market } from '@argus/types';
import { HttpStatus } from '@nestjs/common';
import { AppException } from '../common/app.exception.js';
import type {
  Dispute,
  DisputeStatus,
  Order,
  Prisma,
  ShipmentStatus,
} from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';
import { account, ledger } from '../ledger/ledger.js';
import type { Tx } from '../orders/order-transitions.service.js';

/** Gönderi kargo firmasınca teslim alındı (yolda, teslim edildi veya geri döndü). */
export const HANDED_OVER: readonly ShipmentStatus[] = [
  'ACCEPTED',
  'IN_TRANSIT',
  'DELIVERED',
  'RETURNED',
];

/** Anlaşmalı tarifeden bir gönderinin kargo bedeli (siparişin paket boyutu; yoksa M). */
export function parcelCost(market: Market, order: Order): bigint {
  const size = (order.parcelSize ?? 'M') as ParcelSize;
  return BigInt(getMarketConfig(market).shipping.parcelPrices[size]);
}

/** Uyuşmazlığın durumunu iyimser kilitle değiştirir; arada değiştiyse çakışma. */
export async function moveDispute(
  tx: Tx,
  dispute: Dispute,
  from: DisputeStatus,
  data: Prisma.DisputeUpdateInput,
): Promise<void> {
  const { count } = await tx.dispute.updateMany({
    where: { id: dispute.id, status: from, version: dispute.version },
    data: { version: { increment: 1 } },
  });
  if (count === 0) throw new AppException('payment.errors.conflict', HttpStatus.CONFLICT);
  await tx.dispute.update({ where: { id: dispute.id }, data });
}

/**
 * Haksız çıkan satıcıdan kargo bedeli (ADR-0045, ADR-0046): satıcı bakiyesinden kargo hesabına.
 * Bakiye eksiye düşebilir, sonraki satışlardan mahsup edilir. Anahtar uyuşmazlık ve kalem
 * başına tekildir.
 */
export async function chargeSeller(
  tx: Tx,
  order: Order,
  dispute: Dispute,
  item: 'returnShipping' | 'outboundShipping',
  amount: bigint,
): Promise<void> {
  if (amount <= 0n) return;
  await ledger.post(tx, {
    kind: `dispute.${item}`,
    idempotencyKey: `dispute:${dispute.id}:${item}`,
    currency: order.currency,
    orderId: order.id,
    lines: [
      { account: account.sellerAvailable(order.sellerId), amountMinor: -amount },
      { account: account.shipping, amountMinor: amount },
    ],
  });
}

/** Satıcı ürünü kargoya verdi mi (kargolu siparişte gidiş kargosu bedeli doğdu mu). */
export async function outboundShipped(db: Database, order: Order): Promise<boolean> {
  if (order.fulfillment !== 'SHIPPING') return false;
  const shipment = await db.shipment.findUnique({
    where: { orderId_kind: { orderId: order.id, kind: 'OUTBOUND' } },
  });
  return shipment !== null && shipment.status !== 'CREATED';
}
