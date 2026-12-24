'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Önizleme kutusunun boyutu (px): 4:3 küçük görsel. */
const WIDTH = 360;
const HEIGHT = 270;
const GAP = 12;

interface Preview {
  readonly row: HTMLElement;
  readonly photos: readonly string[];
  readonly index: number;
  readonly top: number;
  readonly left: number;
}

/**
 * Satır önizlemesi (giydirme b1): fareyle tablo satırının üzerine gelince satırın altında (yer
 * yoksa üstünde) 360 px'lik bir kutuda ilanın fotoğrafları görünür; fare satırda sağa sola
 * gittikçe fotoğraf değişir. Satırlar fotoğrafları `data-preview` niteliğinde (boşlukla ayrılmış
 * adresler) taşır. Dokunmatik ekranda önizleme bağlanmaz: dokunuş doğrudan ilana gider. Satır
 * tıklaması `data-row-link` satırındaki `data-row-target` bağlantısına iletilir.
 */
export function RowPreview({ children }: { readonly children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<Preview | null>(null);

  // Satırın herhangi bir yerine tıklama ilana gider: başlık bağlantısına iletilir. Tablo satırında
  // "position: relative" tarayıcıdan tarayıcıya değiştiği için gerdirilmiş bağlantı kullanılmaz.
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const click = (event: MouseEvent) => {
      const target = event.target as Element;
      if (event.defaultPrevented || target.closest('a, button, input, label, select, textarea'))
        return;
      if (window.getSelection()?.toString()) return; // Metin seçimi tıklama sayılmaz.
      target
        .closest('[data-row-link]')
        ?.querySelector<HTMLAnchorElement>('a[data-row-target]')
        ?.click();
    };
    element.addEventListener('click', click);
    return () => element.removeEventListener('click', click);
  }, []);

  useEffect(() => {
    const element = host.current;
    if (!element || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const hide = () => setPreview(null);
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const row = (event.target as Element).closest<HTMLElement>('[data-preview]');
      const photos = row?.dataset.preview?.split(' ').filter(Boolean) ?? [];
      if (!row || photos.length === 0) return hide();
      const rect = row.getBoundingClientRect();
      const ratio = (event.clientX - rect.left) / Math.max(1, rect.width);
      const index = Math.min(photos.length - 1, Math.max(0, Math.floor(ratio * photos.length)));
      const below = rect.bottom + GAP + HEIGHT <= window.innerHeight;
      const top = below ? rect.bottom + GAP : Math.max(GAP, rect.top - GAP - HEIGHT);
      const left = Math.max(
        GAP,
        Math.min(window.innerWidth - WIDTH - GAP, event.clientX - WIDTH / 2),
      );
      setPreview((previous) =>
        previous?.row === row &&
        previous.index === index &&
        previous.top === top &&
        previous.left === left
          ? previous
          : { row, photos: previous?.row === row ? previous.photos : photos, index, top, left },
      );
    };
    element.addEventListener('pointermove', move);
    element.addEventListener('pointerleave', hide);
    window.addEventListener('scroll', hide, { passive: true });
    return () => {
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerleave', hide);
      window.removeEventListener('scroll', hide);
    };
  }, []);

  return (
    <div ref={host}>
      {children}
      {preview ? (
        <div
          aria-hidden
          data-testid="row-preview"
          className="pointer-events-none fixed z-40 overflow-hidden rounded-xl border border-border bg-card-solid shadow-2xl shadow-black/40"
          style={{ top: preview.top, left: preview.left, width: WIDTH, height: HEIGHT }}
        >
          {preview.photos.map((src, i) => (
            // Arama kartının 320 px küçük görselleri; hepsi birden yüklenir, kaydırma akıcı.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={src}
              src={src}
              alt=""
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-150 motion-reduce:transition-none ${
                i === preview.index ? 'opacity-100' : 'opacity-0'
              }`}
              data-active={i === preview.index ? 'true' : undefined}
            />
          ))}
          {preview.photos.length > 1 ? (
            <div className="absolute inset-x-3 bottom-3 flex gap-1" data-testid="row-preview-steps">
              {preview.photos.map((src, i) => (
                <span
                  key={src}
                  className={`h-1 flex-1 rounded-full ${
                    i === preview.index ? 'bg-primary' : 'bg-foreground/40'
                  }`}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
