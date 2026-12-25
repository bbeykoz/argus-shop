'use client';

import { Button } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useState, useTransition } from 'react';
import { useRouter } from '../../i18n/navigation';
import type { RemovedLine } from '../../lib/cart';
import { addToCartAction } from '../../server/actions/cart';
import { announceCart, onCartChange } from './cart-events';

const UNDO_MS = 6_000;

/** Çıkarılan ürün için kısa süre "Geri al" (giydirme d5); süre çubuğu altta akar. */
export function CartUndo() {
  const t = useTranslations('web.cart');
  const router = useRouter();
  const [line, setLine] = useState<RemovedLine | null>(null);
  const [held, setHeld] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  useEffect(
    () =>
      onCartChange((change) => {
        if (!change.removedLine) return;
        setError(null);
        setHeld(false);
        setLine(change.removedLine);
      }),
    [],
  );
  useEffect(() => {
    // Üzerindeyken, odaktayken veya geri alınırken kapanmaz.
    if (!line || held || pending) return;
    const timer = setTimeout(() => setLine(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [line, held, pending]);

  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-24 z-40 mx-auto flex max-w-md justify-center lg:bottom-6"
    >
      {line ? (
        <div
          key={line.listingId}
          className="relative flex w-full items-center gap-3 overflow-hidden rounded-xl border border-border bg-card-solid px-4 py-3 shadow-2xl"
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
          data-testid="cart-undo"
        >
          <p className="line-clamp-2 min-w-0 flex-1 text-sm">
            {error ?? t('removed', { title: line.title })}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await addToCartAction(line.listingId, line.quantity);
                if (result.status !== 'success' || result.data === undefined) {
                  setError(result.message ?? null);
                  return;
                }
                announceCart({ count: result.data, added: line.listingId });
                setLine(null);
                router.refresh();
              })
            }
            data-testid="cart-undo-button"
          >
            {t('undo')}
          </Button>
          <span
            aria-hidden
            className="absolute inset-x-0 bottom-0 h-0.5 origin-left bg-primary motion-safe:animate-[cart-undo_6s_linear_forwards]"
            style={{ animationPlayState: held || pending ? 'paused' : 'running' }}
          />
        </div>
      ) : null}
    </div>
  );
}
