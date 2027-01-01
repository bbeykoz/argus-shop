'use client';

import { useEffect } from 'react';
import { sendBeacon, whenVisible } from '../../lib/send-beacon';

/**
 * İlan görüntüleme bildirimi (ADR-0063): sayfa görünür olunca bir kez gönderilir (arka plan
 * sekmesinde açılan sayfa ancak öne gelince sayılır). İlan sahibine çizilmez. Çerez yok.
 */
export function ListingViewBeacon({ listingId }: { readonly listingId: string }) {
  useEffect(() => whenVisible(() => sendBeacon('/api/analytics/view', { listingId })), [listingId]);
  return null;
}
