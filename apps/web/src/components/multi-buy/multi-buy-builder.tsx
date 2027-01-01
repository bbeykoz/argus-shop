'use client';

import type { MultiBuyRule } from '@argus/config';
import { formatMoney } from '@argus/i18n';
import type { Locale } from '@argus/types';
import { buttonVariants, cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useRef, useState, useTransition } from 'react';
import { Link } from '../../i18n/navigation';
import { bundleOf } from '../../lib/multi-buy';
import { pickRef, type PickProduct } from '../../lib/product-picks';
import { addManyToCartAction } from '../../server/actions/cart';
import { announceCart, flyToCart } from '../cart/cart-events';
import { PickOptions } from '../cart/pick-options';
import { useProductPicks } from '../cart/use-product-picks';
import { useHydrated } from '../form-parts';
import { ScrollRail } from '../scroll-rail';
import { Glyph } from '../world/glyph';

/** Yüzde kampanyasında pakete konabilecek en çok ürün (al-öde paketi kampanyanın adedi kadardır). */
const PICKS_MAX = 10;

/**
 * Paket kurucu (ADR-0144): ürünler kutulara dokunarak konur, bedava gelen ürün ve toplam hemen
 * görünür; paket tek düğmeyle sepete gider. Hesap sepetin kullandığı işlevdir.
 */
export function MultiBuyBuilder({
  rule,
  products,
  locale,
  initial,
}: {
  readonly rule: MultiBuyRule;
  readonly products: readonly PickProduct[];
  readonly locale: Locale;
  /** Ürün sayfasından gelindiyse o ürün pakettedir. */
  readonly initial?: PickProduct | undefined;
}) {
  const t = useTranslations('web.multiBuy');
  const hydrated = useHydrated();
  const { picks, add, remove, choose } = useProductPicks(initial);
  const [result, setResult] = useState<{ added: boolean; error: string | null } | null>(null);
  const [pending, startTransition] = useTransition();
  const button = useRef<HTMLButtonElement>(null);

  const limit = rule.kind === 'BUY_PAY' ? rule.minQuantity : PICKS_MAX;
  const slots = Math.max(rule.minQuantity, picks.length);
  const currency = products[0]!.price.currency;
  const money = (amountMinor: number) => formatMoney({ amountMinor, currency }, locale);
  const { before, saved, after, missing, free } = bundleOf(
    rule,
    picks.map((pick) => pick.product.price.amountMinor),
  );
  const refs = picks.map(pickRef);
  const ready = picks.length > 0 && missing === 0 && refs.every((ref) => ref !== null);
  const toggle = (product: PickProduct) => {
    setResult(null);
    if (picks.some((pick) => pick.product.id === product.id)) remove(product.id);
    else if (picks.length < limit) add(product);
  };
  const addAll = () => {
    const from = button.current;
    startTransition(async () => {
      const done = await addManyToCartAction(refs.flatMap((ref) => ref ?? []));
      if (done.status !== 'success' || !done.data) {
        setResult({ added: false, error: done.message ?? null });
        return;
      }
      const { count, added, failed } = done.data;
      if (from && added.length > 0) await flyToCart(picks[0]?.product.cover ?? null, from);
      for (const ref of added) announceCart({ count, added: ref });
      setResult({
        added: added.length > 0,
        error:
          failed.length > 0
            ? t('builder.failed', { count: failed.length, reason: failed[0]!.message })
            : null,
      });
    });
  };

  return (
    <div className="flex flex-col gap-4" data-testid="multi-buy-builder">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <ol className="flex min-w-0 flex-1 flex-wrap gap-3">
          {Array.from({ length: slots }, (_, i) => {
            const pick = picks[i];
            return (
              <li key={pick?.product.id ?? `slot-${i}`} className="flex w-28 flex-col gap-1.5">
                {pick ? (
                  <button
                    type="button"
                    onClick={() => toggle(pick.product)}
                    aria-label={t('builder.unpick', { title: pick.product.title })}
                    className="multi-buy-drop group relative aspect-square overflow-hidden rounded-xl border-2 border-primary bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    data-testid="multi-buy-slot"
                  >
                    {pick.product.cover ? (
                      // Depodaki 320 px küçük görsel.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={pick.product.cover}
                        alt=""
                        width={112}
                        height={112}
                        className="size-full object-cover"
                      />
                    ) : null}
                    {free.has(i) ? (
                      <span
                        className="absolute inset-x-0 bottom-0 bg-trust py-1 text-center text-xs font-black text-trust-foreground"
                        data-testid="multi-buy-free"
                      >
                        {t('free')}
                      </span>
                    ) : null}
                    <span
                      aria-hidden
                      className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/70 text-sm text-white"
                    >
                      ×
                    </span>
                  </button>
                ) : (
                  <span className="grid aspect-square place-items-center rounded-xl border-2 border-dashed border-border px-2 text-center text-xs text-muted-foreground">
                    {t('builder.slot', { number: i + 1 })}
                  </span>
                )}
                {pick ? (
                  <>
                    <span
                      className={cn(
                        'text-xs font-bold tabular-nums',
                        free.has(i) && 'text-muted-foreground line-through',
                      )}
                    >
                      {formatMoney(pick.product.price, locale)}
                    </span>
                    <PickOptions
                      pick={pick}
                      onChoose={(axis, value) => choose(pick.product.id, axis, value)}
                    />
                  </>
                ) : null}
              </li>
            );
          })}
        </ol>
        <div
          className="flex flex-col gap-2 rounded-xl bg-muted/60 p-4 sm:w-64 sm:shrink-0"
          data-testid="multi-buy-total"
        >
          <p className="flex items-baseline justify-between gap-2 text-sm">
            <span className="text-muted-foreground">{t('builder.total')}</span>
            {saved > 0 ? (
              <s className="tabular-nums text-muted-foreground">{money(before)}</s>
            ) : null}
          </p>
          <p
            className="text-right text-2xl font-extrabold tabular-nums text-price"
            data-testid="multi-buy-after"
          >
            {money(after)}
          </p>
          <p role="status" className="text-sm font-semibold text-trust">
            {missing > 0
              ? t('builder.missing', { count: missing })
              : saved > 0
                ? t('builder.saved', { amount: money(saved) })
                : null}
          </p>
          {result?.added ? (
            <>
              <p role="status" className="text-sm text-trust" data-testid="multi-buy-added">
                {t('builder.added')}
              </p>
              <Link href="/cart" className={buttonVariants({ variant: 'outline' })}>
                {t('builder.goToCart')}
              </Link>
            </>
          ) : (
            <button
              ref={button}
              type="button"
              disabled={!hydrated || !ready || pending}
              aria-busy={pending}
              onClick={addAll}
              className={buttonVariants()}
              data-testid="multi-buy-add"
            >
              {pending
                ? t('builder.adding')
                : missing === 0 && picks.length > 0 && !ready
                  ? t('builder.waitOption')
                  : t('builder.add')}
            </button>
          )}
          {result?.error ? (
            <p role="alert" className="text-xs text-danger">
              {result.error}
            </p>
          ) : null}
        </div>
      </div>
      <h3 className="text-sm font-semibold">{t('builder.products')}</h3>
      <ScrollRail className="gap-3 pb-2" testId="multi-buy-products">
        {products.map((product) => {
          const picked = picks.some((pick) => pick.product.id === product.id);
          return (
            <li key={product.id} className="w-32 shrink-0 snap-start">
              <button
                type="button"
                onClick={() => toggle(product)}
                disabled={!hydrated || (!picked && picks.length >= limit)}
                aria-pressed={picked}
                aria-label={t(picked ? 'builder.unpick' : 'builder.pick', { title: product.title })}
                className="group flex w-full flex-col gap-1 text-left text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                data-testid="multi-buy-product"
              >
                <span
                  className={cn(
                    'relative block aspect-square overflow-hidden rounded-lg border-2 bg-muted transition',
                    picked ? 'border-primary' : 'border-transparent group-hover:border-input',
                  )}
                >
                  {product.cover ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.cover}
                      alt=""
                      width={128}
                      height={128}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  ) : null}
                  <span
                    aria-hidden
                    className={cn(
                      'absolute bottom-1 right-1 grid size-8 place-items-center rounded-full shadow-lg [&>svg]:size-4',
                      picked ? 'bg-primary text-primary-foreground' : 'bg-card-solid',
                    )}
                  >
                    <Glyph name={picked ? 'check' : 'plus'} strokeWidth={2.5} />
                  </span>
                </span>
                <span className="line-clamp-2">{product.title}</span>
                <span className="font-bold tabular-nums">{formatMoney(product.price, locale)}</span>
              </button>
            </li>
          );
        })}
      </ScrollRail>
    </div>
  );
}
