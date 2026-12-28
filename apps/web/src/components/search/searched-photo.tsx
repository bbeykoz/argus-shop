'use client';

import { useTranslations } from 'next-intl';
import { useSyncExternalStore } from 'react';
import { readPreview, tabStore } from '../../lib/photo-search';

const never = () => () => undefined;

/** Aranan fotoğrafın önizlemesi: sunucuda yoktur, bu sekmenin deposundan okunur (ADR-0124). */
export function SearchedPhoto({ id }: { readonly id: string }) {
  const t = useTranslations('web.search');
  const preview = useSyncExternalStore(
    never,
    () => readPreview(tabStore(), id),
    () => null,
  );
  return (
    <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted ring-2 ring-primary/40 ring-offset-2 ring-offset-background">
      {preview ? (
        // eslint-disable-next-line @next/next/no-img-element -- tarayıcıdaki önizleme
        <img
          src={preview}
          alt={t('photoAlt')}
          className="size-full object-cover"
          data-testid="searched-photo"
        />
      ) : null}
    </span>
  );
}
