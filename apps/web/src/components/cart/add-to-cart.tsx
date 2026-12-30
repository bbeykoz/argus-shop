'use client';

import { buttonVariants, cn, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Link } from '../../i18n/navigation';
import { nextInCart } from '../../lib/cart';
import { addToCartAction } from '../../server/actions/cart';
import { useHydrated } from '../form-parts';
import { announceCart, flyToCart, onCartChange } from './cart-events';
import { CartIcon } from './cart-icon';

/**
 * "Sepete Ekle" (giydirme d2): yalnızca mağaza ürünlerinde. Eklenince ürün fotoğrafı üst
 * şeritteki sepete uçar, düğme "Sepete git" olur.
 * Ziyaretçi de ekler: ürün çerezdeki sepete yazılır, girişte hesabına geçer (giydirme d5).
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
  /** Ürün zaten sepette. */
  readonly initial: boolean;
  /** Mağaza stoğu (giydirme d3): 1'den çoksa adet seçilir. */
  readonly maxQuantity?: number;
  /** Sabit özet çubuğu: yalnızca simge. */
  readonly compact?: 'sticky' | 'bar';
}) {
  const t = useTranslations('web.cart');
  const [inCart, setInCart] = useState(initial);
  const [added, setAdded] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const button = useRef<HTMLButtonElement>(null);
  const go = useRef<HTMLAnchorElement>(null);
  useEffect(
    () => onCartChange((change) => setInCart((now) => nextInCart(now, listingId, change))),
    [listingId],
  );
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
      {!compact && !inCart && maxQuantity > 1 ? (
        <label className="flex items-center justify-between gap-3 text-sm font-medium">
          {t('quantity')}
          <Select
            value={quantity}
            disabled={pending || !hydrated}
            onChange={(event) => setQuantity(Number(event.target.value))}
            className="h-9 w-24"
            data-testid="add-to-cart-quantity"
          >
            {Array.from({ length: maxQuantity }, (_, i) => i + 1).map((n) => (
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
            const from = button.current;
            setError(null);
            startTransition(async () => {
              const result = await addToCartAction(listingId, quantity);
              if (result.status !== 'success' || result.data === undefined) {
                setError(result.message ?? null);
                return;
              }
              const count = result.data;
              if (from) await flyToCart(photo, from);
              setAdded(true);
              announceCart({ count, added: listingId });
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
