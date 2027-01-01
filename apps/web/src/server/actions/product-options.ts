'use server';

import type { ListingVariants } from '../../lib/variants';
import { loadPublicListing } from '../listings';

/**
 * Pakete eklenen ürünün beden ve renk seçenekleri (ADR-0138). Ürün artık sepete eklenemiyorsa
 * (kalktı, tükendi) null.
 */
export async function productOptionsAction(
  id: string,
): Promise<{ readonly variants: ListingVariants | null } | null> {
  const listing = await loadPublicListing(id);
  if (listing?.status !== 'ACTIVE' || !listing.cartable || listing.awayUntil) return null;
  if (listing.stock?.max === 0) return null;
  return { variants: listing.variants ?? null };
}
