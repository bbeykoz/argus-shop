'use client';

import { useEffect } from 'react';

const ENDPOINT = '/api/analytics/view';

/**
 * İlan görüntüleme bildirimi (ADR-0063): sayfa görünür olunca bir kez gönderilir (arka plan
 * sekmesinde açılan sayfa ancak öne gelince sayılır). İlan sahibine çizilmez. Çerez yok.
 */
export function ListingViewBeacon({ listingId }: { readonly listingId: string }) {
  useEffect(() => {
    let sent = false;
    const send = () => {
      if (sent || document.visibilityState !== 'visible') return;
      sent = true;
      const body = JSON.stringify({ listingId });
      const beacon =
        typeof navigator.sendBeacon === 'function' &&
        navigator.sendBeacon(ENDPOINT, new Blob([body], { type: 'application/json' }));
      if (!beacon) {
        void fetch(ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          keepalive: true,
        }).catch(() => undefined);
      }
    };
    send();
    document.addEventListener('visibilitychange', send);
    return () => document.removeEventListener('visibilitychange', send);
  }, [listingId]);
  return null;
}
