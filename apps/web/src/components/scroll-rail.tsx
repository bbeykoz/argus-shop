'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type ReactNode } from 'react';

const ARROW =
  'absolute top-1/2 z-10 hidden size-11 -translate-y-1/2 place-items-center rounded-full border border-border bg-card-solid text-foreground shadow-xl shadow-black/40 transition hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-0 motion-reduce:transition-none lg:grid';

const SIDES = ['prev', 'next'] as const;

/**
 * Yatay kayan kart satırı (göze çarpanlar 1). Geniş ekranda iki yanında ok vardır: kaydırılacak yer
 * kalmayınca o yöndeki ok kaybolur. Telefonda parmakla kayar; betik yoksa da kaydırılabilir.
 */
export function ScrollRail({
  className,
  testId,
  children,
}: {
  readonly className: string;
  readonly testId: string;
  /** Satırın `li` öğeleri. */
  readonly children: ReactNode;
}) {
  const t = useTranslations('web.rail');
  const list = useRef<HTMLUListElement>(null);
  const [room, setRoom] = useState({ prev: false, next: false });

  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const measure = () => {
      const prev = el.scrollLeft > 1;
      const next = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setRoom((now) => (now.prev === prev && now.next === next ? now : { prev, next }));
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    el.addEventListener('scroll', measure, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', measure);
    };
  }, []);

  const move = (direction: 1 | -1) => {
    const el = list.current;
    if (!el) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Son görünen kart bir sonraki ekranda da kalsın: yer duygusu kaybolmaz.
    el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: calm ? 'auto' : 'smooth' });
  };

  return (
    <div className="relative">
      <ul ref={list} className={cn('flex snap-x overflow-x-auto', className)} data-testid={testId}>
        {children}
      </ul>
      {SIDES.map((side) => (
        <button
          key={side}
          type="button"
          aria-label={t(side)}
          disabled={!room[side]}
          onClick={() => move(side === 'next' ? 1 : -1)}
          className={cn(ARROW, side === 'prev' ? 'left-1' : 'right-1')}
          data-testid={`${testId}-${side}`}
        >
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            width={20}
            height={20}
            fill="none"
            stroke="currentColor"
            strokeWidth={2.25}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d={side === 'prev' ? 'M12.5 4.5 7 10l5.5 5.5' : 'M7.5 4.5 13 10l-5.5 5.5'} />
          </svg>
        </button>
      ))}
    </div>
  );
}
