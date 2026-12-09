import type { Listing, ListingStatus, Order } from '../generated/prisma/client.js';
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
  if (left === 0) await closeListing(tx, order, now, actorId);
  return count;
}

/** Stoku tükenen yayındaki ilan "satıldı" olur (yeni stokla yeniden yayına girer). */
async function closeListing(
  tx: Tx,
  order: Pick<Order, 'id' | 'listingId'>,
  now: Date,
  actorId: string | null,
): Promise<void> {
  const { count } = await tx.listing.updateMany({
    where: { id: order.listingId, status: 'ACTIVE' },
    data: { status: 'SOLD', soldAt: now },
  });
  if (count === 0) return;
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

/** Ödenmeyen veya iade edilen siparişin kodları stoka döner. */
export async function releaseCodes(tx: Tx, order: Pick<Order, 'id'>): Promise<number> {
  const { count } = await tx.digitalCode.updateMany({
    where: { orderId: order.id, status: 'RESERVED' },
    data: { status: 'AVAILABLE', orderId: null, reservedAt: null },
  });
  return count;
}

// --- Elle teslimli ilanın sayaç stoku (Faz 6c) ----------------------------------------------

/** Dijital siparişin stok alanları. */
type StockOrder = Pick<Order, 'id' | 'listingId' | 'quantity' | 'digitalDelivery'>;

/** Elle teslimde stok ilandaki sayaçtan koşullu düşer; yetmezse `false`. */
async function reserveUnits(tx: Tx, order: StockOrder): Promise<boolean> {
  const { count } = await tx.listing.updateMany({
    where: { id: order.listingId, status: 'ACTIVE', stock: { gte: order.quantity } },
    data: { stock: { increment: -order.quantity } },
  });
  return count > 0;
}

/**
 * Siparişin stoğunu ayırır: anında teslimde kodlar, elle teslimde ilandaki sayaç. Stok
 * yetmezse `false`; eşzamanlı kod çakışmasında `CodeRaceError`.
 */
export function reserveStock(tx: Tx, order: StockOrder, now: Date): Promise<boolean> {
  return order.digitalDelivery === 'INSTANT'
    ? reserveCodes(tx, order, now)
    : reserveUnits(tx, order);
}

/**
 * Teslim: anında teslimde kodlar satılır (dönen değer satılan kod sayısı). Elle teslimde stok
 * sipariş açılırken düşmüştü; sayaç sıfır ve bekleyen başka sipariş yoksa ilan "satıldı" olur.
 */
export async function sellStock(
  tx: Tx,
  order: StockOrder,
  now: Date,
  actorId: string | null,
): Promise<number> {
  if (order.digitalDelivery === 'INSTANT') return sellCodes(tx, order, now, actorId);
  const listing = await tx.listing.findUnique({
    where: { id: order.listingId },
    select: { stock: true },
  });
  const waiting = await tx.order.count({
    where: {
      listingId: order.listingId,
      id: { not: order.id },
      status: { in: ['PENDING_PAYMENT', 'PAID'] },
    },
  });
  if ((listing?.stock ?? 0) === 0 && waiting === 0) await closeListing(tx, order, now, actorId);
  return order.quantity;
}

/** Ödenmeyen veya iade edilen siparişin stoğu geri döner. */
export async function releaseStock(tx: Tx, order: StockOrder): Promise<void> {
  if (order.digitalDelivery === 'INSTANT') {
    await releaseCodes(tx, order);
    return;
  }
  // Stoku olan (elle teslimli) ilanda sayaç geri artar; ilan silinmişse dokunulmaz.
  await tx.listing.updateMany({
    where: { id: order.listingId, stock: { not: null } },
    data: { stock: { increment: order.quantity } },
  });
}

/**
 * Stoku bittiği için satılmış ilan yeni stokla (kod veya sayaç) yeniden yayına girer; yayın
 * süresi geçtiyse süresi dolmuş olur (satıcı yeniler).
 */
export async function reopenListing(
  tx: Tx,
  listing: Pick<Listing, 'id' | 'expiresAt'>,
  actorId: string,
  now = new Date(),
): Promise<void> {
  const to: ListingStatus = listing.expiresAt && listing.expiresAt > now ? 'ACTIVE' : 'EXPIRED';
  const { count } = await tx.listing.updateMany({
    where: { id: listing.id, status: 'SOLD' },
    data: { status: to, soldAt: null },
  });
  if (count === 0) return;
  await tx.listingEvent.create({
    data: { listingId: listing.id, fromStatus: 'SOLD', toStatus: to, actorId, reason: 'restock' },
  });
}
