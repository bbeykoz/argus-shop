'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import type { ReviewPhoto } from '../../lib/reviews';

const ARROW =
  'absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/65 text-2xl text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white';

function Arrow({ back = false }: { readonly back?: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      width={20}
      height={20}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
    >
      <path d={back ? 'M12.5 4l-6 6 6 6' : 'M7.5 4l6 6-6 6'} />
    </svg>
  );
}

/**
 * Alıcı fotoğrafları (ADR-0137): küçük resimler; seçilen, pencerede büyür. Ok tuşları ve
 * düğmelerle gezinilir, Escape ya da boşluğa tıklamak kapatır.
 */
export function ReviewPhotos({
  photos,
  label,
  size = 'sm',
  testId = 'review-photos',
}: {
  readonly photos: readonly ReviewPhoto[];
  /** Listenin ekran okuyucudaki adı. */
  readonly label: string;
  /** `lg`: bölümün başındaki şerit. */
  readonly size?: 'sm' | 'lg';
  readonly testId?: string;
}) {
  const t = useTranslations('web.product');
  const dialog = useRef<HTMLDialogElement>(null);
  const [index, setIndex] = useState(0);
  const current = photos[index] ?? photos[0];
  if (!current) return null;
  const total = photos.length;
  const nameOf = (i: number) => t('photo', { index: i + 1, total });
  const move = (step: number) => setIndex((i) => (i + step + total) % total);
  return (
    <>
      <ul
        className={cn('flex gap-2', size === 'lg' ? 'overflow-x-auto pb-1' : 'flex-wrap')}
        aria-label={label}
        data-testid={testId}
      >
        {photos.map((photo, i) => (
          <li key={photo.id} className="shrink-0">
            <button
              type="button"
              onClick={() => {
                setIndex(i);
                dialog.current?.showModal();
              }}
              aria-label={nameOf(i)}
              className={cn(
                'block overflow-hidden rounded-lg border border-border bg-muted transition hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:hover:-translate-y-0.5',
                size === 'lg' ? 'size-28 sm:size-32' : 'size-20',
              )}
            >
              {/* Depodaki işlenmiş küçük görsel (320 px WebP); next/image gerekmez. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photo.thumb}
                alt=""
                width={photo.width}
                height={photo.height}
                loading="lazy"
                decoding="async"
                className="size-full object-cover"
              />
            </button>
          </li>
        ))}
      </ul>
      <dialog
        ref={dialog}
        aria-label={label}
        onClick={(event) => {
          if (event.target === event.currentTarget) event.currentTarget.close();
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight') move(1);
          if (event.key === 'ArrowLeft') move(-1);
        }}
        className="m-auto max-h-none max-w-none bg-transparent p-0 text-white backdrop:bg-black/85"
        data-testid="review-photo-viewer"
      >
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element -- depodaki büyük boy */}
          <img
            src={current.full}
            alt={nameOf(index)}
            width={current.width}
            height={current.height}
            loading="lazy"
            className="h-auto max-h-[86vh] w-auto max-w-[94vw] rounded-lg object-contain"
          />
          <p
            aria-hidden
            className="absolute bottom-3 left-3 rounded-full bg-black/65 px-2.5 py-1 text-xs font-semibold tabular-nums"
          >
            {t('gallery', { index: index + 1, total })}
          </p>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="absolute right-3 top-3 rounded-full bg-black/65 px-3 py-1.5 text-sm font-semibold transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            data-testid="review-photo-close"
          >
            {t('close')}
          </button>
          {total > 1 ? (
            <>
              <button
                type="button"
                onClick={() => move(-1)}
                aria-label={t('prev')}
                className={cn(ARROW, 'left-3')}
              >
                <Arrow back />
              </button>
              <button
                type="button"
                onClick={() => move(1)}
                aria-label={t('next')}
                className={cn(ARROW, 'right-3')}
              >
                <Arrow />
              </button>
            </>
          ) : null}
        </div>
      </dialog>
    </>
  );
}
