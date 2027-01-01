'use client';

import { buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { Link } from '../../i18n/navigation';
import type { OutfitProduct } from '../../lib/outfits';
import { PickOptions } from '../cart/pick-options';
import { useAddPicks } from '../cart/use-add-picks';
import { useProductPicks } from '../cart/use-product-picks';

/** Kombinin bedenleri: her parçanın seçenekleri, sonra hepsi tek düğmeyle sepete. */
export function OutfitBag({ products }: { readonly products: readonly OutfitProduct[] }) {
  const t = useTranslations('web.outfits.bag');
  const { picks, choose } = useProductPicks(products);
  const cart = useAddPicks(picks);
  return (
    <section
      aria-label={t('title')}
      className="flex flex-col gap-3 border-t border-border pt-4"
      data-testid="outfit-bag"
    >
      <h2 className="text-sm font-bold">{t('title')}</h2>
      <ul className="flex flex-col gap-3">
        {picks.map((pick) => (
          <li key={pick.product.id} className="flex items-start gap-3">
            <span className="size-12 shrink-0 overflow-hidden rounded-lg bg-muted">
              {pick.product.cover ? (
                // Depodaki 320 px küçük görsel.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={pick.product.cover}
                  alt=""
                  width={48}
                  height={48}
                  className="size-full object-cover"
                />
              ) : null}
            </span>
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <p className="line-clamp-1 text-sm">{pick.product.title}</p>
              <PickOptions
                pick={pick}
                onChoose={(axis, value) => {
                  cart.reset();
                  choose(pick.product.id, axis, value);
                }}
              />
            </div>
          </li>
        ))}
      </ul>
      {cart.added ? (
        <>
          <p role="status" className="text-sm font-semibold text-trust" data-testid="outfit-added">
            {t('added')}
          </p>
          <Link href="/cart" className={buttonVariants({ variant: 'outline' })}>
            {t('goToCart')}
          </Link>
        </>
      ) : (
        <button
          ref={cart.button}
          type="button"
          disabled={!cart.ready || cart.pending}
          aria-busy={cart.pending}
          onClick={cart.addAll}
          className={buttonVariants()}
          data-testid="outfit-add"
        >
          {t(cart.pending ? 'adding' : cart.ready ? 'add' : 'wait')}
        </button>
      )}
      {cart.error ? (
        <p role="alert" className="text-xs text-danger">
          {cart.error}
        </p>
      ) : null}
    </section>
  );
}
