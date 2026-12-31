import {
  Prisma,
  type Listing,
  type ListingStatus,
  type Order,
  type OrderStatus,
} from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';

/** Prisma işlem istemcisi: kod stoku her zaman bir işlemin içinde değişir. */
type Tx = Parameters<Parameters<Database['$transaction']>[0]>[0];

/**
 * Rezerve ilanı siparişin sonucuna göre bırakır (ADR-0032). İlan bu arada başka duruma
 * geçmişse (ör. moderasyon) dokunulmaz.
 */
export async function settleListing(
  tx: Tx,
  order: Pick<Order, 'id' | 'listingId'>,
  mode: 'sold' | 'release',
  now: Date,
  actorId: string | undefined,
): Promise<void> {
  const listing = await tx.listing.findUnique({
    where: { id: order.listingId },
    select: { status: true, expiresAt: true },
  });
  if (listing?.status !== 'RESERVED') return;
  const to: ListingStatus =
    mode === 'sold' ? 'SOLD' : listing.expiresAt && listing.expiresAt > now ? 'ACTIVE' : 'EXPIRED';
  const { count } = await tx.listing.updateMany({
    where: { id: order.listingId, status: 'RESERVED' },
    data: { status: to, ...(to === 'SOLD' ? { soldAt: now } : {}) },
  });
  if (count === 0) return;
  await tx.listingEvent.create({
    data: {
      listingId: order.listingId,
      fromStatus: 'RESERVED',
      toStatus: to,
      actorId: actorId ?? null,
      reason: `order:${order.id}`,
    },
  });
}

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

// --- İlandaki sayaç stoku: elle teslimli dijital (Faz 6c), mağaza ürünü (ADR-0101) ------------

/** Dijital siparişin stok alanları. */
type StockOrder = Pick<Order, 'id' | 'listingId' | 'quantity' | 'digitalDelivery' | 'variantId'>;
type UnitOrder = Pick<Order, 'id' | 'listingId' | 'quantity' | 'variantId'>;

/** Bitmiş sipariş: ayırdığı adet ya satıldı ya geri döndü. */
const CLOSED_ORDERS: readonly OrderStatus[] = ['COMPLETED', 'CANCELLED', 'REFUNDED'];

/**
 * Stok ilandaki sayaçtan koşullu düşer; yetmezse `false`. Seçenekli üründe (ADR-0138) seçeneğin
 * sayacı da düşer: ikisi birlikte değişir, bu yüzden `false` dönünce işlem geri alınmalıdır. İlan
 * her zaman seçenekten önce kilitlenir.
 */
export async function reserveUnits(tx: Tx, order: UnitOrder): Promise<boolean> {
  const { count } = await tx.listing.updateMany({
    where: {
      id: order.listingId,
      status: 'ACTIVE',
      stock: { gte: order.quantity },
      // Sipariş hazırlanırken seçenek eklendi veya kaldırıldıysa alıcı güncel ilanla dener.
      hasVariants: order.variantId !== null,
    },
    data: { stock: { increment: -order.quantity } },
  });
  if (count === 0) return false;
  if (order.variantId === null) return true;
  const variant = await tx.listingVariant.updateMany({
    where: {
      id: order.variantId,
      listingId: order.listingId,
      stock: { gte: order.quantity },
    },
    data: { stock: { increment: -order.quantity } },
  });
  return variant.count > 0;
}

/**
 * Siparişin stoğunu ayırır: anında teslimde kodlar, elle teslimde ilandaki sayaç. Stok
 * yetmezse `false`; eşzamanlı kod çakışmasında `CodeRaceError`.
 */
export function reserveStock(
  tx: Tx,
  order: StockOrder,
  now: Date,
  actorId: string,
): Promise<boolean> {
  if (order.digitalDelivery === 'INSTANT') return reserveCodes(tx, order, now);
  if (order.digitalDelivery === 'ACCOUNT') return reserveListing(tx, order, actorId);
  return reserveUnits(tx, order);
}

/** Hesap satışında ilan tek adettir: fiziksel üründeki gibi rezerve edilir (ADR-0040). */
async function reserveListing(tx: Tx, order: StockOrder, actorId: string): Promise<boolean> {
  const { count } = await tx.listing.updateMany({
    where: { id: order.listingId, status: 'ACTIVE' },
    data: { status: 'RESERVED' },
  });
  if (count === 0) return false;
  await tx.listingEvent.create({
    data: { listingId: order.listingId, fromStatus: 'ACTIVE', toStatus: 'RESERVED', actorId },
  });
  return true;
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
  if (order.digitalDelivery === 'ACCOUNT') {
    await settleListing(tx, order, 'sold', now, actorId ?? undefined);
    return order.quantity;
  }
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
export async function releaseStock(
  tx: Tx,
  order: StockOrder,
  now: Date,
  actorId: string | undefined,
): Promise<void> {
  if (order.digitalDelivery === 'INSTANT') {
    await releaseCodes(tx, order);
    return;
  }
  if (order.digitalDelivery === 'ACCOUNT') {
    await settleListing(tx, order, 'release', now, actorId);
    return;
  }
  await releaseUnits(tx, order);
}

/**
 * Ayrılan adet sayaca döner; ilan silinmişse veya stoğu kaldırılmışsa dokunulmaz. Satıcının bu
 * arada kaldırdığı seçeneğin adedi hiçbir seçeneğe ait değildir: seçenekli ilana dönmez.
 */
export async function releaseUnits(tx: Tx, order: UnitOrder): Promise<void> {
  const { count } = await tx.listing.updateMany({
    where: {
      id: order.listingId,
      stock: { not: null },
      hasVariants: order.variantId !== null,
    },
    data: { stock: { increment: order.quantity } },
  });
  if (count === 0 || order.variantId === null) return;
  await tx.listingVariant.updateMany({
    where: { id: order.variantId },
    data: { stock: { increment: order.quantity } },
  });
}

/**
 * Stoklu mağaza ürününün siparişi tamamlandı (ADR-0101). Adet sipariş açılırken düşmüştü; sayaç
 * sıfırsa ve adedi geri dönebilecek başka açık sipariş yoksa ilan "satıldı" olur.
 */
export async function sellUnits(
  tx: Tx,
  order: UnitOrder,
  now: Date,
  actorId: string | null,
): Promise<void> {
  // Son iki sipariş aynı anda tamamlanırsa ikisi de ötekini açık görmesin: ilan satırı kilitlenir.
  await tx.$queryRaw(Prisma.sql`
    SELECT "id" FROM "Listing" WHERE "id" = ${order.listingId}::uuid FOR UPDATE`);
  const listing = await tx.listing.findUnique({
    where: { id: order.listingId },
    select: { stock: true },
  });
  if (listing?.stock !== 0) return;
  const open = await tx.order.count({
    where: {
      listingId: order.listingId,
      id: { not: order.id },
      status: { notIn: [...CLOSED_ORDERS] },
    },
  });
  if (open === 0) await closeListing(tx, order, now, actorId);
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
