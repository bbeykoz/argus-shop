'use client';

import { buttonVariants, cn } from '@argus/ui';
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
 * şeritteki sepete uçar, düğme "Sepete git" olur. Girişsiz kullanıcı girişe gider ve döner.
 */
export function AddToCart({
  listingId,
  photo,
  initial,
  loginHref,
  compact = false,
}: {
  readonly listingId: string;
  readonly photo: string | null;
  /** Ürün zaten sepette. */
  readonly initial: boolean;
  readonly loginHref?: string | undefined;
  /** Sabit özet çubuğu: yalnızca simge. */
  readonly compact?: boolean;
}) {
  const t = useTranslations('web.cart');
  const [inCart, setInCart] = useState(initial);
  const [added, setAdded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const button = useRef<HTMLButtonElement>(null);
  useEffect(
    () => onCartChange((change) => setInCart((now) => nextInCart(now, listingId, change))),
    [listingId],
  );
  const size = compact ? 'sm' : 'lg';
  const testId = compact ? 'sticky-add-to-cart' : 'add-to-cart';
  const label = (text: string) => (
    <>
      <CartIcon size={compact ? 18 : 20} />
      <span className={compact ? 'sr-only' : undefined}>{text}</span>
    </>
  );

  if (loginHref) {
    return (
      <Link href={loginHref as never} className={buttonVariants({ size })} data-testid={testId}>
        {label(t('add'))}
      </Link>
    );
  }
  return (
    <div className="flex flex-col gap-1.5">
      {inCart ? (
        <Link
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
              const result = await addToCartAction(listingId);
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
