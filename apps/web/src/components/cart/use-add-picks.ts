'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState, useTransition } from 'react';
import { pickRef, type ProductPick } from '../../lib/product-picks';
import { addManyToCartAction } from '../../server/actions/cart';
import { announceCart, flyToCart } from './cart-events';

/**
 * Seçilen ürünleri tek düğmeyle sepete ekler (paket kurucu, kombin). `ready`: her ürünün bedeni ve
 * rengi seçili. Biri eklenemezse diğerleri eklenir ve nedeni `error` olur.
 */
export function useAddPicks(picks: readonly ProductPick[]) {
  const t = useTranslations('web.multiBuy.builder');
  const button = useRef<HTMLButtonElement>(null);
  const [result, setResult] = useState<{ added: boolean; error: string | null } | null>(null);
  const [pending, startTransition] = useTransition();
  const refs = picks.map(pickRef);
  return {
    button,
    pending,
    added: result?.added ?? false,
    error: result?.error ?? null,
    ready: picks.length > 0 && refs.every((ref) => ref !== null),
    /** Seçim değişince önceki sonuç silinir. */
    reset: () => setResult(null),
    addAll: () => {
      const from = button.current;
      startTransition(async () => {
        const done = await addManyToCartAction(refs.flatMap((ref) => ref ?? []));
        if (done.status !== 'success' || !done.data) {
          setResult({ added: false, error: done.message ?? null });
          return;
        }
        const { count, added, failed } = done.data;
        if (from) await flyToCart(picks[0]?.product.cover ?? null, from);
        for (const ref of added) announceCart({ count, added: ref });
        setResult({
          added: true,
          error:
            failed.length > 0
              ? t('failed', { count: failed.length, reason: failed[0]!.message })
              : null,
        });
      });
    },
  };
}
