'use client';

import { cartRef } from '@argus/types';
import { buttonVariants, cn, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Link } from '../../i18n/navigation';
import { nextRefs } from '../../lib/cart';
import { addToCartAction } from '../../server/actions/cart';
import { useHydrated } from '../form-parts';
import { useVariantChoice } from '../variants/variant-context';
import { announceCart, flyToCart, onCartChange } from './cart-events';
import { CartIcon } from './cart-icon';

/**
 * "Sepete Ekle" (giydirme d2): yalnızca mağaza ürünlerinde. Eklenince ürün fotoğrafı üst
 * şeritteki sepete uçar, düğme "Sepete git" olur.
 * Ziyaretçi de ekler: ürün çerezdeki sepete yazılır, girişte hesabına geçer (giydirme d5).
 * Seçenekli üründe (ADR-0138) seçilen beden ve renk eklenir; seçilmemişse seçiciye götürür.
 */
export function AddToCart({
  listingId,
  photo,
  initial,
  maxQuantity = 1,
  compact,
}: {
  readonly listingId: string;
  readonly photo: string | null;
  /** Bu ürünün sepetteki satırları (`cartRef`). */
  readonly initial: readonly string[];
  /** Mağaza stoğu (giydirme d3): 1'den çoksa adet seçilir. */
  readonly maxQuantity?: number;
  /** Sabit özet çubuğu: yalnızca simge. */
  readonly compact?: 'sticky' | 'bar';
}) {
  const t = useTranslations('web.cart');
  const choice = useVariantChoice();
  const ref = cartRef({ listingId, variantId: choice?.variant?.id });
  const [refs, setRefs] = useState(initial);
  const inCart = refs.includes(ref) && !(choice && !choice.variant);
  const [addedRef, setAddedRef] = useState<string | null>(null);
  const added = addedRef === ref;
  const limit = choice ? (choice.variant?.max ?? 1) : maxQuantity;
  const [picked, setQuantity] = useState(1);
  // Az stoklu bedene geçilince önce seçilen adet onun sınırına iner.
  const quantity = Math.min(picked, limit);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const button = useRef<HTMLButtonElement>(null);
  const go = useRef<HTMLAnchorElement>(null);
  useEffect(() => onCartChange((change) => setRefs((now) => nextRefs(now, change))), []);
  // Düğme "Sepete git" bağlantısına dönüşünce klavye odağı kaybolmaz.
  useEffect(() => {
    if (added && inCart && document.activeElement === document.body) {
      go.current?.focus({ preventScroll: true });
    }
  }, [added, inCart]);
  const size = compact ? 'sm' : 'lg';
  const testId = compact ? `${compact}-add-to-cart` : 'add-to-cart';
  const label = (text: string) => (
    <>
      <CartIcon size={compact ? 18 : 20} />
      <span className={compact ? 'sr-only' : undefined}>{text}</span>
    </>
  );

  return (
    <div className="flex flex-col gap-1.5">
      {!compact && !inCart && limit > 1 ? (
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          {t('quantity')}
          <Select
            value={quantity}
            disabled={pending || !hydrated}
            onChange={(event) => setQuantity(Number(event.target.value))}
            className="h-9 w-24"
            data-testid="add-to-cart-quantity"
          >
            {Array.from({ length: limit }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </Select>
        </label>
      ) : null}
      {inCart ? (
        <Link
          ref={go}
          href="/cart"
          className={cn(
            buttonVariants({ variant: 'outline', size }),
            'border-primary/60 text-primary',
          )}
          data-testid={`${testId}-go`}
        >
          {label(t('goTo'))}
        </Link>
      ) : (
        <button
          ref={button}
          type="button"
          className={buttonVariants({ size })}
          disabled={pending || !hydrated}
          aria-busy={pending}
          data-testid={testId}
          onClick={() => {
            if (choice && !choice.variant) {
              choice.ask();
              return;
            }
            const from = button.current;
            setError(null);
            startTransition(async () => {
              const result = await addToCartAction(ref, quantity);
              if (result.status !== 'success' || result.data === undefined) {
                setError(result.message ?? null);
                return;
              }
              const count = result.data;
              if (from) await flyToCart(photo, from);
              setAddedRef(ref);
              announceCart({ count, added: ref });
            });
          }}
        >
          {label(pending ? t('adding') : t('add'))}
        </button>
      )}
      {compact ? null : (
        <p role="status" className="text-center text-xs text-trust empty:hidden">
          {added && inCart ? t('added') : null}
        </p>
      )}
      {error ? (
        <p role="alert" className="text-xs text-danger" data-testid="add-to-cart-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
