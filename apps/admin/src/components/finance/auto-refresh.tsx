'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Hazırlanan rapor varken sayfayı aralıklarla yeniler (sunucu bileşeni yeniden çizilir). */
export function AutoRefresh({
  active,
  seconds = 5,
}: {
  readonly active: boolean;
  readonly seconds?: number;
}) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(timer);
  }, [active, seconds, router]);
  return null;
}
