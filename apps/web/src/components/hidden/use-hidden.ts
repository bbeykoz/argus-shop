'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { hiddenCookie, hiddenInCookies, parseHidden, type Hidden } from '../../lib/hidden-cards';

const CHANGE_EVENT = 'argus:hidden';

const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
};

/** Çerezdeki gizlenenler; sunucu çiziminde boştur (sunucu gizlenenleri zaten çizmez). */
export function useHidden(): readonly [Hidden, (next: Hidden) => void] {
  const raw = useSyncExternalStore(
    subscribe,
    () => hiddenInCookies(document.cookie),
    () => '',
  );
  const hidden = useMemo(() => parseHidden(raw), [raw]);
  return [hidden, writeHidden];
}

function writeHidden(next: Hidden): void {
  document.cookie = hiddenCookie(next);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
