'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { OptionView } from '../../lib/listing-api';
import { dependentOptionsAction } from '../../server/actions/listings';

export type DependentOptions =
  | { readonly status: 'idle' | 'loading' | 'failed'; readonly options: readonly [] }
  | { readonly status: 'ready'; readonly options: readonly OptionView[] };

const NONE: readonly [] = [];
const IDLE: DependentOptions = { status: 'idle', options: NONE };

/**
 * Bağımlı seçim listeleri (marka → seri → model, giydirme b3): yalnızca üstü değişen alan
 * yeniden istenir. Eski yanıt yeni seçimin üzerine yazılmaz; hata olursa `retry` ile yinelenir.
 */
export function useDependentOptions(
  categoryId: string,
  attributes: readonly { readonly key: string; readonly dependsOn: string | null }[],
  valueOf: (key: string) => string,
) {
  const [lists, setLists] = useState<Readonly<Record<string, DependentOptions>>>({});
  /** Alan başına son istenen üst değer. */
  const asked = useRef(new Map<string, string>());

  const load = useCallback(
    async (key: string, parent: string) => {
      const set = (value: DependentOptions) => setLists((now) => ({ ...now, [key]: value }));
      if (!parent) {
        set(IDLE);
        return;
      }
      set({ status: 'loading', options: NONE });
      const options = await dependentOptionsAction(categoryId, key, parent).catch(() => null);
      if (asked.current.get(key) !== parent) return;
      set(options ? { status: 'ready', options } : { status: 'failed', options: NONE });
    },
    [categoryId],
  );

  const parents = attributes
    .filter((a) => a.dependsOn !== null)
    .map((a) => [a.key, valueOf(a.dependsOn!)] as const);
  const signature = JSON.stringify(parents);
  useEffect(() => {
    for (const [key, parent] of JSON.parse(signature) as [string, string][]) {
      if (asked.current.get(key) === parent) continue;
      asked.current.set(key, parent);
      void load(key, parent);
    }
  }, [signature, load]);

  return {
    of: (key: string) => lists[key] ?? IDLE,
    retry: (key: string) => void load(key, asked.current.get(key) ?? ''),
  };
}
