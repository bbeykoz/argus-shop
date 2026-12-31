import type { StoresConfig } from '@argus/config';
import type { Listing, ListingStatus } from '../generated/prisma/client.js';
import type { Database } from '../infra/database-router.js';

/** Stok girilebilen ilan durumları (süresi dolmuş veya reddedilmiş ilana değil). */
export const STOCK_OPEN: readonly ListingStatus[] = [
  'DRAFT',
  'PENDING_REVIEW',
  'ACTIVE',
  'PASSIVE',
  'SOLD',
];

/**
 * Stok girilebilen fiziksel ilan (giydirme d3, ADR-0101): kargolu ve güvenli ödemeli. Elden
 * teslim ve kapora buluşma gerektirir, ürün tektir. Satıcının mağazası ayrıca denetlenir.
 */
export function stockableListing(
  listing: Pick<Listing, 'delivery' | 'safePayment'>,
  depositCategory: boolean,
): boolean {
  return (
    listing.safePayment &&
    !depositCategory &&
    listing.delivery.includes('SHIPPING') &&
    !listing.delivery.includes('DIGITAL')
  );
}

/** Satıcının etkin aboneliği olan mağazası var mı. */
export async function hasActiveStore(
  db: Pick<Database, 'store'>,
  userId: string,
  now: Date,
): Promise<boolean> {
  const store = await db.store.findFirst({
    where: {
      userId,
      user: { storeSubscriptions: { some: { cancelledAt: null, endsAt: { gt: now } } } },
    },
    select: { userId: true },
  });
  return store !== null;
}

/**
 * Alıcının gördüğü stok: seçebileceği en çok adet ve azaldıysa kalan sayı. Bol stoğun sayısı
 * herkese gösterilmez.
 */
export function stockView(
  stock: number,
  rules: StoresConfig['stock'],
): { readonly max: number; readonly left: number | null } {
  return {
    max: Math.min(stock, rules.maxQuantityPerOrder),
    left: stock <= rules.lowAt ? stock : null,
  };
}
