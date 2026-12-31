'use client';

import { formatPrice } from '@argus/i18n/client';
import { listingSlugParam, type Locale } from '@argus/types';
import { buttonVariants } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useRef, useState, useTransition } from 'react';
import { createPortal } from 'react-dom';
import { Link } from '../../i18n/navigation';
import type { ListingCard } from '../../lib/listing-api';
import type { ProductChip } from '../../lib/product-card';
import { quickLookAction } from '../../server/actions/quick-look';

type Details = 'idle' | 'gone' | { readonly description: string };

/**
 * Hızlı bak (giydirme c, şaşırtma 1): görselin köşesindeki göz düğmesi ilanı sayfadan çıkmadan bir
 * pencerede açar. Pencere kart verisiyle hemen çizilir; açıklama özeti sunucudan gelir. İlan
 * kalkmışsa pencere bunu yazar. Esc kapatır; odak düğmeye döner.
 */
export function QuickLook({
  card,
  chips,
  locale,
}: {
  readonly card: ListingCard;
  readonly chips: readonly ProductChip[];
  readonly locale: Locale;
}) {
  const t = useTranslations('web.product');
  const dialog = useRef<HTMLDialogElement | null>(null);
  // Pencere ilk açılışta gövdeye taşınır: kartın fare ve saydamlık efektleri ona geçmez.
  const [mounted, setMounted] = useState(false);
  const pendingOpen = useRef(false);
  const opener = useRef<HTMLButtonElement>(null);
  const strip = useRef<HTMLUListElement>(null);
  const [details, setDetails] = useState<Details>('idle');
  const [index, setIndex] = useState(0);
  const [pending, startTransition] = useTransition();
  const photos =
    card.photos && card.photos.length > 0 ? card.photos : card.cover ? [card.cover] : [];
  const titleId = `quick-look-${card.id}`;

  function open() {
    if (dialog.current) dialog.current.showModal();
    else {
      pendingOpen.current = true;
      setMounted(true);
    }
    if (details !== 'idle') return;
    startTransition(async () => {
      const found = await quickLookAction(card.id);
      setDetails(found ?? 'gone');
    });
  }

  function go(next: number) {
    const list = strip.current;
    const target = Math.max(0, Math.min(photos.length - 1, next));
    list?.children[target]?.scrollIntoView({ block: 'nearest', inline: 'start' });
    setIndex(target);
  }

  function onScroll() {
    const list = strip.current;
    if (!list || list.clientWidth === 0) return;
    setIndex(Math.round(list.scrollLeft / list.clientWidth));
  }

  return (
    <>
      <button
        ref={opener}
        type="button"
        onClick={open}
        aria-haspopup="dialog"
        aria-label={t('quickLookOf', { title: card.title })}
        title={t('quickLook')}
        className="grid h-9 w-9 place-items-center rounded-full bg-card-solid/95 text-foreground shadow-lg ring-1 ring-border transition hover:bg-card-solid hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        data-testid="quick-look-open"
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          width={18}
          height={18}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
          <circle cx={12} cy={12} r={3} />
        </svg>
      </button>
      {mounted
        ? createPortal(
            <dialog
              ref={(element) => {
                dialog.current = element;
                if (element && pendingOpen.current) {
                  pendingOpen.current = false;
                  element.showModal();
                }
              }}
              aria-labelledby={titleId}
              onClose={() => opener.current?.focus()}
              className="m-auto w-[min(48rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-border bg-card-solid p-0 text-foreground backdrop:bg-black/60"
              data-testid="quick-look"
            >
              <div className="grid sm:grid-cols-2">
                <div className="relative bg-muted">
                  {photos.length > 0 ? (
                    <ul
                      ref={strip}
                      onScroll={onScroll}
                      className="flex aspect-square snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
                      data-testid="quick-look-photos"
                    >
                      {photos.map((photo, i) => (
                        <li key={photo} className="w-full shrink-0 snap-start">
                          {/* Depodaki küçük görsel; kart verisiyle hemen açılır. */}
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={photo}
                            alt={t('photo', { index: i + 1, total: photos.length })}
                            width={320}
                            height={320}
                            className="h-full w-full object-cover"
                          />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="flex aspect-square items-center justify-center text-sm text-muted-foreground">
                      {t('noPhoto')}
                    </div>
                  )}
                  {photos.length > 1 ? (
                    <>
                      <button
                        type="button"
                        onClick={() => go(index - 1)}
                        disabled={index === 0}
                        aria-label={t('prev')}
                        className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-card-solid/90 shadow disabled:opacity-40"
                      >
                        <span aria-hidden>‹</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => go(index + 1)}
                        disabled={index === photos.length - 1}
                        aria-label={t('next')}
                        className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-card-solid/90 shadow disabled:opacity-40"
                      >
                        <span aria-hidden>›</span>
                      </button>
                      <p
                        className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-2 py-0.5 text-xs tabular-nums text-white"
                        aria-live="polite"
                        data-testid="quick-look-counter"
                      >
                        {t('photo', { index: index + 1, total: photos.length })}
                      </p>
                    </>
                  ) : null}
                </div>
                <div className="flex flex-col gap-3 p-5">
                  {card.facts?.brand ? (
                    <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                      {card.facts.brand}
                    </p>
                  ) : null}
                  <h2 id={titleId} className="text-lg font-semibold leading-snug">
                    {card.title}
                  </h2>
                  {card.price ? (
                    <p className="text-2xl font-extrabold text-price">
                      {formatPrice(card.price, locale)}
                    </p>
                  ) : null}
                  <ul className="flex flex-wrap gap-1.5">
                    {card.facts?.size ? (
                      <li className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium">
                        {t('size', { size: card.facts.size })}
                      </li>
                    ) : null}
                    {chips.map((chip) => (
                      <li
                        key={chip.key}
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          chip.key === 'condition'
                            ? 'border border-border'
                            : chip.key === 'freeShipping'
                              ? 'bg-info text-info-foreground'
                              : 'bg-trust/15 text-trust'
                        }`}
                      >
                        {chip.text}
                      </li>
                    ))}
                  </ul>
                  <div
                    className="min-h-16 text-sm text-muted-foreground"
                    data-testid="quick-look-details"
                  >
                    {details === 'gone' ? (
                      <p
                        className="font-medium text-danger"
                        role="alert"
                        data-testid="quick-look-gone"
                      >
                        {t('gone')}
                      </p>
                    ) : typeof details === 'object' ? (
                      <p className="whitespace-pre-line">{details.description}</p>
                    ) : pending ? (
                      <p aria-busy="true">{t('loading')}</p>
                    ) : null}
                  </div>
                  <div className="mt-auto flex flex-wrap gap-2 pt-2">
                    {details === 'gone' ? null : (
                      <Link
                        href={{
                          pathname: '/listing/[slug]',
                          params: { slug: listingSlugParam(card.slug, card.id) },
                        }}
                        className={buttonVariants({ variant: 'info', size: 'sm' })}
                        data-testid="quick-look-go"
                      >
                        {t('goTo')}
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => dialog.current?.close()}
                      className={buttonVariants({ variant: 'outline', size: 'sm' })}
                      data-testid="quick-look-close"
                    >
                      {t('close')}
                    </button>
                  </div>
                </div>
              </div>
            </dialog>,
            document.body,
          )
        : null}
    </>
  );
}
