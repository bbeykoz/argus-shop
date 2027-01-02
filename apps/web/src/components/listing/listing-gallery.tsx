'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { ListingVideo, PhotoView } from '../../lib/listing-api';
import { gallerySlides, videoLength } from '../../lib/listing-video';
import { MorphTarget } from '../transition/morph';
import { useVariantChoice } from '../variants/variant-context';
import { PlayIcon } from './video-badge';

const THUMB = 'relative block h-16 w-16 shrink-0 overflow-hidden rounded-md border-2';

/** Sessiz başlatır; "hareketi azalt" tercihinde ziyaretçi kendisi oynatır. */
function autoplay(video: HTMLVideoElement | null) {
  if (!video || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Tarayıcı izin vermezse kapak ve oynat düğmesi kalır.
  void video.play().catch(() => undefined);
}

/**
 * İlan galerisi: büyük görsel ve küçük resimler; ok tuşlarıyla gezinilir. Onaylanmış video
 * (rakip 3b) kapaktan sonraki sıradadır ve seçilince sessiz oynar. Renk seçilince o rengin
 * fotoğrafına döner (ADR-0152).
 */
export function ListingGallery({
  listingId,
  photos,
  video = null,
  title,
  counter = false,
}: {
  /** Kartın kapağı bu ilanın büyük görseline uçar. */
  readonly listingId: string;
  readonly photos: readonly PhotoView[];
  readonly video?: ListingVideo | null;
  readonly title: string;
  /** Görselin köşesinde "3 / 12" sayacı (ürün sayfası; giydirme c). */
  readonly counter?: boolean;
}) {
  const t = useTranslations('web.listing');
  const tProduct = useTranslations('web.product');
  const [index, setIndex] = useState(0);
  const slides = gallerySlides(photos, video);
  const choice = useVariantChoice();
  const color = choice?.selection.color;
  const [shownColor, setShownColor] = useState(color);
  if (color !== shownColor) {
    setShownColor(color);
    const photo = color && choice?.view.photos[color];
    const at = photo
      ? slides.findIndex((slide) => slide.kind === 'photo' && slide.photo.id === photo.id)
      : -1;
    if (at !== -1) setIndex(at);
  }
  const current = slides[index];
  if (!current) {
    return (
      <p className="rounded-lg bg-muted p-6 text-center text-sm text-muted-foreground">
        {t('noPhotos')}
      </p>
    );
  }
  const move = (step: number) => setIndex((i) => (i + step + slides.length) % slides.length);
  const labelOf = (slide: (typeof slides)[number]) =>
    slide.kind === 'video'
      ? t('videoAlt', { title })
      : t('photoAlt', { title, index: slide.number });
  const videoIndex = slides.findIndex((slide) => slide.kind === 'video');
  return (
    <div
      className="flex flex-col gap-2"
      role="group"
      aria-roledescription={t('gallery')}
      aria-label={labelOf(current)}
      tabIndex={0}
      onKeyDown={(event) => {
        // Oynatıcının ok tuşları videoyu ileri geri sarar.
        if (event.target instanceof HTMLVideoElement) return;
        if (event.key === 'ArrowRight') move(1);
        if (event.key === 'ArrowLeft') move(-1);
      }}
      data-testid="listing-gallery"
    >
      {/* Depodaki işlenmiş görseller (WebP, boyutlu); next/image optimizasyonu gerekmez. */}
      <div className="relative">
        {current.kind === 'photo' ? (
          <MorphTarget kind="listing" id={listingId}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={current.photo.medium}
              srcSet={`${current.photo.thumb} 320w, ${current.photo.medium} 800w, ${current.photo.large} 1600w`}
              sizes="(min-width: 1024px) 800px, 100vw"
              width={current.photo.width}
              height={current.photo.height}
              alt={labelOf(current)}
              fetchPriority={index === 0 ? 'high' : undefined}
              className="max-h-[32rem] w-full rounded-lg bg-muted object-contain"
            />
          </MorphTarget>
        ) : (
          <video
            ref={autoplay}
            src={current.video.url}
            poster={current.video.poster}
            width={current.video.width}
            height={current.video.height}
            controls
            muted
            loop
            playsInline
            preload="metadata"
            aria-label={labelOf(current)}
            className="max-h-[32rem] w-full rounded-lg bg-black object-contain"
            data-testid="gallery-video"
          />
        )}
        {counter && slides.length > 1 && current.kind === 'photo' ? (
          <p
            className="absolute bottom-3 left-3 rounded-full bg-black/65 px-2.5 py-1 text-xs font-semibold tabular-nums text-white"
            aria-hidden
            data-testid="gallery-counter"
          >
            {tProduct('gallery', { index: index + 1, total: slides.length })}
          </p>
        ) : null}
        {video && current.kind === 'photo' ? (
          <button
            type="button"
            onClick={() => setIndex(videoIndex)}
            className="absolute bottom-3 right-3 flex items-center gap-2 rounded-full bg-black/75 py-1.5 pl-1.5 pr-3.5 text-sm font-semibold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:hover:scale-105"
            data-testid="gallery-video-open"
          >
            <span className="grid size-7 place-items-center rounded-full bg-white text-black">
              <PlayIcon size={14} />
            </span>
            {t('watchVideo')}
            <span aria-hidden className="tabular-nums opacity-80">
              {videoLength(video.durationMs)}
            </span>
          </button>
        ) : null}
      </div>
      {slides.length > 1 ? (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {slides.map((slide, i) => (
            <li key={slide.kind === 'photo' ? slide.photo.id : slide.video.id}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-current={i === index ? 'true' : undefined}
                aria-label={labelOf(slide)}
                className={thumbClass(i === index)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={slide.kind === 'photo' ? slide.photo.thumb : slide.video.poster}
                  alt=""
                  width={64}
                  height={64}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
                {slide.kind === 'video' ? (
                  <span
                    aria-hidden
                    className="absolute inset-0 grid place-items-center bg-black/40 text-white"
                  >
                    <PlayIcon size={20} />
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function thumbClass(active: boolean) {
  return cn(THUMB, active ? 'border-primary' : 'border-transparent opacity-80 hover:opacity-100');
}
