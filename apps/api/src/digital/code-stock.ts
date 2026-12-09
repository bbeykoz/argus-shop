import type { Order } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';

/** Prisma işlem istemcisi: kod stoku her zaman bir işlemin içinde değişir. */
type Tx = Parameters<Parameters<Database['$transaction']>[0]>[0];

/**
 * Ayırma sırasında başka bir sipariş aynı kodları kaptı: işlem geri alınır ve yeniden denenir
 * (ADR-0038). Stok gerçekten yetmiyorsa `reserveCodes` hiç denemeden `false` döner.
 */
export class CodeRaceError extends Error {
  constructor() {
    super('Dijital kodlar başka bir siparişe ayrıldı');
  }
}

/**
 * Siparişe en eski kullanılabilir kodlardan `quantity` adet ayırır. Koşullu güncelleme yalnızca
 * hâlâ kullanılabilir olan kodları alır; eksik kalırsa `CodeRaceError` ile işlem geri alınır.
 * Stok yetersizse `false`.
 */
export async function reserveCodes(
  tx: Tx,
  order: Pick<Order, 'id' | 'listingId' | 'quantity'>,
  now: Date,
): Promise<boolean> {
  const free = await tx.digitalCode.findMany({
    where: { listingId: order.listingId, status: 'AVAILABLE' },
    select: { id: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: order.quantity,
  });
  if (free.length < order.quantity) return false;
  const { count } = await tx.digitalCode.updateMany({
    where: { id: { in: free.map((c) => c.id) }, status: 'AVAILABLE' },
    data: { status: 'RESERVED', orderId: order.id, reservedAt: now },
  });
  if (count < order.quantity) throw new CodeRaceError();
  return true;
}

/**
 * Ayrılmış kodlar alıcıya teslim edildi (satıldı). Stokta ne kullanılabilir ne ayrılmış kod
 * kalmadıysa yayındaki ilan "satıldı" olur; yeni kod yüklenince yeniden yayına girer.
 * Dönen değer satılan kod sayısıdır.
 */
export async function sellCodes(
  tx: Tx,
  order: Pick<Order, 'id' | 'listingId'>,
  now: Date,
  actorId: string | null,
): Promise<number> {
  const { count } = await tx.digitalCode.updateMany({
    where: { orderId: order.id, status: 'RESERVED' },
    data: { status: 'SOLD', soldAt: now },
  });
  const left = await tx.digitalCode.count({
    where: { listingId: order.listingId, status: { in: ['AVAILABLE', 'RESERVED'] } },
  });
  if (left > 0) return count;
  const { count: closed } = await tx.listing.updateMany({
    where: { id: order.listingId, status: 'ACTIVE' },
    data: { status: 'SOLD', soldAt: now },
  });
  if (closed > 0) {
    await tx.listingEvent.create({
      data: {
        listingId: order.listingId,
        fromStatus: 'ACTIVE',
        toStatus: 'SOLD',
        actorId,
        reason: `order:${order.id}`,
      },
    });
  }
  return count;
}

/** Ödenmeyen veya iade edilen siparişin kodları stoka döner. */
export async function releaseCodes(tx: Tx, order: Pick<Order, 'id'>): Promise<number> {
  const { count } = await tx.digitalCode.updateMany({
    where: { orderId: order.id, status: 'RESERVED' },
    data: { status: 'AVAILABLE', orderId: null, reservedAt: null },
  });
  return count;
}
