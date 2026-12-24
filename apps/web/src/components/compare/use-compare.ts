'use client';

import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { compareStorageKey, readCompare, toggleCompare, type CompareItem } from '../../lib/compare';

/** Aynı sekmedeki değişikliği bildirmek için (storage olayı yalnızca diğer sekmelere gider). */
const CHANGE_EVENT = 'argus:compare';

function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  } catch {
    // Depolama kapalı veya dolu: karşılaştırma tutulmaz.
  }
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** Marketin karşılaştırma listesi; sunucu çiziminde boş. */
export function useCompare(market: string) {
  const key = compareStorageKey(market);
  const raw = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  const items = useMemo(() => readCompare(raw), [raw]);
  const toggle = useCallback(
    (item: CompareItem) => {
      const next = toggleCompare(items, item);
      if (next !== items) write(key, next.length > 0 ? JSON.stringify(next) : null);
    },
    [items, key],
  );
  const clear = useCallback(() => write(key, null), [key]);
  return { items, toggle, clear };
}
