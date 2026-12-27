'use client';

import { cn } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState, type RefObject } from 'react';
import { useRouter } from '../i18n/navigation';
import { firstImage, preparePhoto, rememberPreview, tabStore } from '../lib/photo-search';

/** Aramanın hâli: fotoğraf bakılırken önizlemesi, olmadıysa nedeni. */
export type PhotoSearchState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'looking'; readonly preview: string | null }
  | { readonly kind: 'failed'; readonly message: string };

export interface PhotoSearch {
  readonly state: PhotoSearchState;
  readonly input: RefObject<HTMLInputElement | null>;
  open(): void;
  dismiss(): void;
  /** Seçilen, yapıştırılan ya da bırakılan dosyalar; görsel varsa arar ve true döner. */
  search(files: Iterable<File> | null | undefined): boolean;
}

/** Fotoğrafla arama (rakip 3c, ADR-0124): küçült, gönder, benzer ilanlara git. */
export function usePhotoSearch(): PhotoSearch {
  const t = useTranslations('web.nav.photoSearch');
  const locale = useLocale();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState<PhotoSearchState>({ kind: 'idle' });

  const run = async (file: File) => {
    request.current?.abort();
    const abort = new AbortController();
    request.current = abort;
    const show = (next: PhotoSearchState) => {
      if (!abort.signal.aborted) setState(next);
    };
    show({ kind: 'looking', preview: null });
    const photo = await preparePhoto(file);
    if (!photo) return show({ kind: 'failed', message: t('unreadable') });
    show({ kind: 'looking', preview: photo.preview });
    try {
      const response = await fetch(`/api/search/photo?locale=${locale}`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/jpeg' },
        body: photo.body,
        signal: abort.signal,
      });
      const data = (await response.json().catch(() => null)) as {
        id?: string;
        message?: string | null;
      } | null;
      if (!response.ok || !data?.id) {
        return show({ kind: 'failed', message: data?.message || t('failed') });
      }
      rememberPreview(tabStore(), data.id, photo.preview);
      show({ kind: 'idle' });
      if (!abort.signal.aborted) {
        router.push({ pathname: '/search', query: { like: data.id } });
      }
    } catch {
      show({ kind: 'failed', message: t('failed') });
    }
  };

  return {
    state,
    input,
    open: () => input.current?.click(),
    dismiss: () => {
      request.current?.abort();
      setState({ kind: 'idle' });
    },
    search: (files) => {
      const file = firstImage(files);
      if (file) void run(file);
      return file !== null;
    },
  };
}

/** Arama kutusunun içindeki kamera düğmesi; telefonda kamera ya da galeri açılır. */
export function PhotoSearchButton({
  photo,
  className,
}: {
  readonly photo: PhotoSearch;
  readonly className?: string;
}) {
  const t = useTranslations('web.nav.photoSearch');
  return (
    <>
      <button
        type="button"
        onClick={photo.open}
        aria-label={t('label')}
        title={t('label')}
        className={cn(
          'grid size-9 place-items-center rounded-lg text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-safe:hover:scale-110',
          className,
        )}
        data-testid="photo-search"
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          width={20}
          height={20}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.4-2h6.2l1.4 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5z" />
          <circle cx="12" cy="12.8" r="3.3" />
        </svg>
      </button>
      <input
        ref={photo.input}
        type="file"
        accept="image/*"
        // Düğme açar; ekran okuyucuya ikinci bir "fotoğrafla ara" düğmesi olarak görünmez.
        hidden
        data-testid="photo-search-input"
        onChange={(event) => {
          photo.search(event.target.files);
          // Aynı fotoğraf yeniden seçilebilsin.
          event.target.value = '';
        }}
      />
    </>
  );
}

/** Kutunun altındaki durum: üzerinden ışık geçen fotoğraf ya da hata. */
export function PhotoSearchPanel({
  photo,
  className,
}: {
  readonly photo: PhotoSearch;
  readonly className?: string;
}) {
  const t = useTranslations('web.nav.photoSearch');
  const { state } = photo;
  if (state.kind === 'idle') return null;
  const looking = state.kind === 'looking';
  return (
    <div
      className={cn('flex items-center gap-4 p-3', className)}
      role={looking ? 'status' : 'alert'}
      data-testid="photo-search-panel"
    >
      {looking ? (
        <span className="photo-scan relative block size-16 shrink-0 overflow-hidden rounded-lg bg-muted">
          {state.preview ? (
            // eslint-disable-next-line @next/next/no-img-element -- tarayıcıdaki önizleme
            <img src={state.preview} alt="" className="size-full object-cover" />
          ) : null}
        </span>
      ) : null}
      <p className="flex-1 text-sm">
        <span className="font-semibold">{looking ? t('looking') : state.message}</span>
        {looking ? (
          <span className="block text-xs text-muted-foreground">{t('private')}</span>
        ) : null}
      </p>
      <button
        type="button"
        onClick={looking ? photo.dismiss : photo.open}
        className="rounded-lg px-3 py-2 text-sm font-semibold text-primary hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {looking ? t('cancel') : t('again')}
      </button>
    </div>
  );
}
