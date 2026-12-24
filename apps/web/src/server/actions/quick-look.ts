'use server';

import { excerpt } from '../../lib/product-card';
import { loadPublicListing } from '../listings';

/** Hızlı bak penceresindeki açıklama özetinin en fazla uzunluğu. */
const EXCERPT_MAX = 280;

/**
 * Hızlı bak (giydirme c): pencere kart verisiyle hemen açılır, açıklama özeti buradan gelir.
 * İlan kalkmış veya yayında değilse `null`: pencere bunu söyler.
 */
export async function quickLookAction(
  id: string,
): Promise<{ readonly description: string } | null> {
  const listing = await loadPublicListing(id);
  if (!listing) return null;
  return { description: excerpt(listing.description, EXCERPT_MAX) };
}
