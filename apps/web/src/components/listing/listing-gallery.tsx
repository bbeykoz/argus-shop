'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { PhotoView } from '../../lib/listing-api';

const THUMB = 'h-16 w-16 shrink-0 overflow-hidden rounded-md border-2';

/** İlan galerisi: büyük görsel ve küçük resimler; ok tuşlarıyla gezinilir. */
export function ListingGallery({
  photos,
  title,
}: {
  readonly photos: readonly PhotoView[];
  readonly title: string;
}) {
  const t = useTranslations('web.listing');
  const [index, setIndex] = useState(0);
  const current = photos[index];
  if (!current) {
    return (
      <p className="rounded-lg bg-muted p-6 text-center text-sm text-muted-foreground">
        {t('noPhotos')}
      </p>
    );
  }
  const move = (step: number) => setIndex((i) => (i + step + photos.length) % photos.length);
  return (
    <div
      className="flex flex-col gap-2"
      role="group"
      aria-roledescription={t('gallery')}
      aria-label={t('photoAlt', { title, index: index + 1 })}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') move(1);
        if (event.key === 'ArrowLeft') move(-1);
      }}
      data-testid="listing-gallery"
    >
      {/* Depodaki işlenmiş görseller (WebP, boyutlu); next/image optimizasyonu gerekmez. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={current.medium}
        srcSet={`${current.thumb} 320w, ${current.medium} 800w, ${current.large} 1600w`}
        sizes="(min-width: 1024px) 800px, 100vw"
        width={current.width}
        height={current.height}
        alt={t('photoAlt', { title, index: index + 1 })}
        fetchPriority={index === 0 ? 'high' : undefined}
        className="max-h-[32rem] w-full rounded-lg bg-muted object-contain"
      />
      {photos.length > 1 ? (
        <ul className="flex gap-2 overflow-x-auto pb-1">
          {photos.map((photo, i) => (
            <li key={photo.id}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                aria-current={i === index ? 'true' : undefined}
                aria-label={t('photoAlt', { title, index: i + 1 })}
                className={thumbClass(i === index)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.thumb}
                  alt=""
                  width={64}
                  height={64}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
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
