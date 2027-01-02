'use client';

import { cn } from '@argus/ui';
import { useEffect, useState, type ReactNode } from 'react';

/**
 * Sabit özet çubuğu (giydirme b2, sahibinden deseni): fiyat bloğu ekranın üstünden çıkınca
 * üstte fiyat, öne çıkan alanlar ve satıcı adı görünür (telefonda alttaki işlem çubuğu vardır). "Hareketi azalt"ta kaymadan belirir.
 * Ürün sayfasında (giydirme d1) küçük fotoğraf ve ana eylem de gösterilir.
 */
export function StickySummary({
  targetId,
  title,
  price,
  facts,
  seller,
  photo = null,
  action,
}: {
  /** Gözlenen fiyat bloğunun kimliği. */
  readonly targetId: string;
  readonly title: string;
  readonly price: ReactNode;
  readonly facts: readonly string[];
  readonly seller: string;
  readonly photo?: string | null;
  readonly action?: ReactNode;
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const target = document.getElementById(targetId);
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => {
      // Yalnızca blok yukarı kaydırılıp çıkınca (aşağıda kalınca değil).
      setShown(!!entry && !entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [targetId]);
  return (
    <div
      aria-hidden={!shown}
      inert={!shown}
      data-testid="sticky-summary"
      data-shown={shown ? 'true' : 'false'}
      className={cn(
        'fixed inset-x-0 top-0 z-30 max-lg:hidden print:hidden border-b border-border bg-card-solid/95 shadow-lg shadow-black/30 backdrop-blur transition-transform duration-200 motion-reduce:transition-none',
        shown ? 'translate-y-0' : '-translate-y-full',
      )}
    >
      <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-2 text-sm">
        {photo ? (
          // Depodaki 320 px küçük görsel.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo}
            alt=""
            width={40}
            height={48}
            loading="lazy"
            className="h-12 w-10 shrink-0 rounded-md object-cover"
          />
        ) : null}
        <p className="min-w-0 flex-1 truncate font-medium">{title}</p>
        <ul className="flex items-center gap-3 text-xs text-muted-foreground">
          {facts.map((fact) => (
            <li key={fact}>{fact}</li>
          ))}
          <li className="font-medium text-foreground">{seller}</li>
        </ul>
        <p className="shrink-0 text-base font-bold text-price">{price}</p>
        {action}
      </div>
    </div>
  );
}
