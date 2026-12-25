import { digitalDeliveryOf } from '../digital/digital-codes.service.js';
import type { Listing } from '../generated/prisma/client.js';

export type CartFulfillment = 'SHIPPING' | 'DIGITAL';
export type CartCandidate = Pick<
  Listing,
  'status' | 'priceMinor' | 'safePayment' | 'delivery' | 'attributes'
>;

/**
 * İlanın sepetteki teslim şekli; sepete giremiyorsa null (giydirme d2, ADR-0100). Kargolu ürün ve
 * anında teslimli kod girer. Elden teslim, elle teslim, hesap satışı ve kapora girmez: bunlar
 * alıcının ek bilgisini veya buluşmayı gerektirir. Satıcının mağaza olması ayrıca denetlenir.
 */
export function cartFulfillment(
  listing: CartCandidate,
  listingType: string,
  depositCategory: boolean,
): CartFulfillment | null {
  if (listing.status !== 'ACTIVE' || listing.priceMinor === null) return null;
  if (!listing.safePayment || depositCategory) return null;
  if (listing.delivery.includes('DIGITAL')) {
    return digitalDeliveryOf(listingType, listing.attributes) === 'INSTANT' ? 'DIGITAL' : null;
  }
  return listing.delivery.includes('SHIPPING') ? 'SHIPPING' : null;
}
