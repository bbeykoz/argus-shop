'use client';

import type { OutfitSlot } from '@argus/config';
import { formatMoney } from '@argus/i18n';
import { listingSlugParam, type Locale } from '@argus/types';
import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useRef, type CSSProperties } from 'react';
import { Link } from '../../i18n/navigation';
import type { OutfitProduct } from '../../lib/outfits';
import { Glyph } from '../world/glyph';

/** Parmakla bu kadar (piksel) kaydırmak bir ürün ilerletir. */
const SWIPE = 40;
const ROUND =
  'absolute top-1/2 z-10 grid size-9 -translate-y-1/2 place-items-center rounded-full border border-border bg-card-solid text-xl shadow-lg transition hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:hidden';
const PILL =
  'inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full border px-2 sm:px-2.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/** Kombinin bir parçası: ortada seçili ürün, yanlarda sıradakiler; gardırop rayı gibi kayar. */
export function OutfitRow({
  slot,
  name,
  products,
  current,
  direction,
  locked,
  off,
  optional,
  ready,
  locale,
  onPick,
  onLock,
  onOff,
}: {
  readonly slot: OutfitSlot;
  readonly name: string;
  readonly products: readonly OutfitProduct[];
  readonly current: OutfitProduct;
  /** Son geçişin yönü: yeni ürün o taraftan gelir. */
  readonly direction: 1 | -1;
  readonly locked: boolean;
  readonly off: boolean;
  readonly optional: boolean;
  /** Sayfa etkileşime hazır. */
  readonly ready: boolean;
  readonly locale: Locale;
  readonly onPick: (id: string, direction: 1 | -1) => void;
  readonly onLock: () => void;
  readonly onOff: () => void;
}) {
  const t = useTranslations('web.outfits');
  const touch = useRef<number | null>(null);
  const count = products.length;
  const index = products.indexOf(current);
  const at = (offset: number) => products[(index + offset + count) % count]!;
  const step = (towards: 1 | -1) => onPick(at(towards).id, towards);
  // Az üründe aynı ürün iki yanda birden görünmesin.
  const reach = Math.min(2, Math.floor((count - 1) / 2));
  const sides = Array.from({ length: reach * 2 + 1 }, (_, i) => i - reach);
  const href = {
    pathname: '/listing/[slug]' as const,
    params: { slug: listingSlugParam(current.slug, current.id) },
  };

  return (
    <li
      className={cn(
        'flex min-w-0 flex-col gap-3 rounded-2xl border border-border bg-card p-3 sm:p-4',
        // İlk üç parça üstte yan yana, diğer ikisi altta; telefonda ikişerli.
        optional ? 'md:col-span-3' : 'md:col-span-2',
        'max-md:last:odd:col-span-2',
      )}
      data-testid={`outfit-${slot}`}
      data-listing={off ? undefined : current.id}
    >
      <div className="flex items-center gap-1.5">
        <h2 className="min-w-0 flex-1 text-sm font-bold leading-tight">{name}</h2>
        {optional ? (
          <button
            type="button"
            onClick={onOff}
            disabled={!ready}
            aria-label={t(off ? 'addPiece' : 'removePiece', { name })}
            className={cn(PILL, 'border-border hover:border-foreground')}
            data-testid={`outfit-${slot}-toggle`}
          >
            {off ? null : (
              <span aria-hidden className="text-base leading-none sm:hidden">
                ×
              </span>
            )}
            <span className={cn(!off && 'max-sm:hidden')}>{t(off ? 'add' : 'remove')}</span>
          </button>
        ) : null}
        {off ? null : (
          <button
            type="button"
            onClick={onLock}
            disabled={!ready}
            aria-pressed={locked}
            aria-label={t('lockPiece', { name })}
            className={cn(
              PILL,
              locked
                ? 'border-foreground bg-foreground text-background'
                : 'border-border hover:border-foreground',
            )}
            data-testid={`outfit-${slot}-lock`}
          >
            <span aria-hidden className="[&>svg]:size-4">
              <Glyph name="lock" />
            </span>
            <span className="max-sm:hidden">{t(locked ? 'locked' : 'lock')}</span>
          </button>
        )}
      </div>
      {off ? (
        <p className="py-4 text-center text-sm text-muted-foreground">{t('removed')}</p>
      ) : (
        <>
          <div
            className="relative"
            onTouchStart={(event) => {
              touch.current = event.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(event) => {
              const moved = (event.changedTouches[0]?.clientX ?? 0) - (touch.current ?? 0);
              if (touch.current !== null && count > 1 && Math.abs(moved) > SWIPE) {
                step(moved < 0 ? 1 : -1);
              }
              touch.current = null;
            }}
          >
            <button
              type="button"
              onClick={() => step(-1)}
              disabled={!ready || count < 2}
              aria-label={t('previous', { name })}
              className={cn(ROUND, 'left-0')}
              data-testid={`outfit-${slot}-previous`}
            >
              ‹
            </button>
            <div className="flex items-center justify-center gap-2 overflow-hidden rounded-xl sm:gap-3">
              {sides.map((offset) =>
                offset === 0 ? (
                  <span
                    key={current.id}
                    className="outfit-in relative block aspect-square w-[72%] max-w-44 shrink-0 overflow-hidden rounded-xl bg-muted shadow-lg shadow-black/25"
                    style={{ '--outfit-from': direction } as CSSProperties}
                  >
                    <Photo product={current} size={176} />
                    {locked ? (
                      <span
                        aria-hidden
                        className="absolute right-2 top-2 grid size-7 place-items-center rounded-full bg-black/70 text-white [&>svg]:size-4"
                      >
                        <Glyph name="lock" />
                      </span>
                    ) : null}
                  </span>
                ) : (
                  // Oklar klavye ve ekran okuyucu içindir; yandaki fotoğraf fare kısayoludur.
                  <button
                    key={at(offset).id}
                    type="button"
                    tabIndex={-1}
                    aria-hidden
                    onClick={() => onPick(at(offset).id, offset > 0 ? 1 : -1)}
                    className={cn(
                      'aspect-square w-20 shrink-0 overflow-hidden rounded-xl bg-muted transition hover:opacity-100',
                      Math.abs(offset) === 1 ? 'opacity-70' : 'hidden opacity-40 md:block',
                    )}
                  >
                    <Photo product={at(offset)} size={80} />
                  </button>
                ),
              )}
            </div>
            <button
              type="button"
              onClick={() => step(1)}
              disabled={!ready || count < 2}
              aria-label={t('next', { name })}
              className={cn(ROUND, 'right-0')}
              data-testid={`outfit-${slot}-next`}
            >
              ›
            </button>
          </div>
          <p className="flex flex-col items-center gap-0.5 text-center text-sm" aria-live="polite">
            <Link href={href} prefetch={false} className="line-clamp-1 font-medium hover:underline">
              {current.title}
            </Link>
            <span>
              <strong className="tabular-nums text-price">
                {formatMoney(current.price, locale)}
              </strong>
              {current.store ? (
                <span className="text-muted-foreground"> · {current.store.name}</span>
              ) : null}
            </span>
          </p>
        </>
      )}
    </li>
  );
}

const Photo = ({ product, size }: { readonly product: OutfitProduct; readonly size: number }) =>
  product.cover ? (
    // Depodaki 320 px küçük görsel; adı hemen altında yazar. `lazy`: React her rafın fotoğraflarını
    // sayfa başında ön yüklemesin.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={product.cover}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className="size-full object-cover"
    />
  ) : null;
