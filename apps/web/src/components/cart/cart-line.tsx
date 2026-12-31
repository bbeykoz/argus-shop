'use client';

import { formatMoney } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { cn, Select } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { Link } from '../../i18n/navigation';
import { priceChange, type CartLine as Line } from '../../lib/cart';
import { listPrice } from '../../lib/coupons';
import { removeFromCartAction, setCartQuantityAction } from '../../server/actions/cart';
import { useHydrated } from '../form-parts';
import { announceCart, focusAfterRemove } from './cart-events';
import { CartIcon } from './cart-icon';

/** Sepet satırı: fotoğraf, başlık, fiyat değişimi, kargo, adet ve çıkarma. */
export function CartLine({
  line,
  locale,
  reason = null,
}: {
  readonly line: Line;
  readonly locale: Locale;
  /** Alınamıyorsa çevrilmiş nedeni. */
  readonly reason?: string | null;
}) {
  const t = useTranslations('web.cart');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const change = reason ? null : priceChange(line);
  const run = (action: () => ReturnType<typeof removeFromCartAction>, removing = false) => {
    setError(null);
    const refocus = removing ? focusAfterRemove(line.ref) : null;
    startTransition(async () => {
      const result = await action();
      if (result.status === 'success' && result.data !== undefined) {
        const { ref, title, quantity } = line;
        announceCart({
          count: result.data,
          ...(removing
            ? {
                removed: ref,
                ...(reason ? {} : { removedLine: { ref, title, quantity } }),
              }
            : {}),
        });
        refocus?.();
      } else {
        setError(result.message ?? null);
      }
    });
  };
  const shipping = line.amounts
    ? line.fulfillment === 'DIGITAL'
      ? t('instant')
      : line.amounts.shippingPayer === 'SELLER'
        ? t('freeShipping')
        : t('shipping', { amount: formatMoney(line.amounts.shipping, locale) })
    : null;

  return (
    <li
      className={cn(
        'flex gap-3 py-4 transition-opacity first:pt-0 last:pb-0',
        pending && 'opacity-50',
      )}
      aria-busy={pending}
      data-testid="cart-line"
      data-listing={line.listingId}
    >
      <Link
        href={{
          pathname: '/listing/[slug]',
          params: { slug: listingSlugParam(line.slug, line.listingId) },
        }}
        className="h-24 w-20 shrink-0 overflow-hidden rounded-lg bg-muted"
        tabIndex={-1}
        aria-hidden
      >
        {line.cover ? (
          // Depodaki 320 px küçük görsel.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={line.cover}
            alt=""
            width={80}
            height={96}
            loading="lazy"
            className={cn('h-full w-full object-cover', reason && 'grayscale')}
          />
        ) : (
          <span className="flex h-full items-center justify-center text-muted-foreground">
            <CartIcon size={24} />
          </span>
        )}
      </Link>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <Link
          href={{
            pathname: '/listing/[slug]',
            params: { slug: listingSlugParam(line.slug, line.listingId) },
          }}
          className={cn(
            'line-clamp-2 font-medium hover:underline',
            reason && 'text-muted-foreground',
          )}
        >
          {line.title}
        </Link>
        {line.variant ? (
          <p className="text-sm text-muted-foreground" data-testid="cart-line-variant">
            {line.variant}
          </p>
        ) : null}
        {reason ? (
          <p className="text-sm text-warning-foreground" data-testid="cart-line-reason">
            {reason}
          </p>
        ) : null}
        {shipping ? <p className="text-xs text-muted-foreground">{shipping}</p> : null}
        {change ? (
          <p
            className={cn(
              'w-fit rounded-lg px-2 py-0.5 text-xs font-semibold',
              change.direction === 'cheaper'
                ? 'bg-trust/15 text-trust'
                : 'bg-warning text-warning-foreground',
            )}
            data-testid="cart-price-change"
            data-direction={change.direction}
          >
            {t(change.direction, { amount: formatMoney(change.amount, locale) })}
          </p>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center gap-3 pt-1">
          {line.maxQuantity > 1 || (reason && line.maxQuantity > 0) ? (
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              {t('quantity')}
              <Select
                value={line.quantity}
                disabled={pending || !hydrated}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  run(() => setCartQuantityAction(line.ref, next));
                }}
                className="h-8 w-20"
                data-testid="cart-quantity"
              >
                {[
                  ...new Set([
                    ...Array.from({ length: line.maxQuantity }, (_, i) => i + 1),
                    line.quantity,
                  ]),
                ].map((n) => (
                  <option key={n} value={n} disabled={n > line.maxQuantity}>
                    {n}
                  </option>
                ))}
              </Select>
            </label>
          ) : null}
          <button
            type="button"
            className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-danger hover:underline"
            aria-label={t('removeOf', { title: line.title })}
            disabled={pending || !hydrated}
            onClick={() => run(() => removeFromCartAction(line.ref), true)}
            data-cart-remove={line.ref}
            data-testid="cart-remove"
          >
            {t('remove')}
          </button>
        </div>
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </div>
      <p
        className={cn(
          'shrink-0 text-right font-bold tabular-nums',
          reason ? 'text-muted-foreground' : 'text-price',
        )}
      >
        {line.amounts
          ? formatMoney(listPrice(line.amounts), locale)
          : line.price
            ? formatMoney(line.price, locale)
            : null}
      </p>
    </li>
  );
}
