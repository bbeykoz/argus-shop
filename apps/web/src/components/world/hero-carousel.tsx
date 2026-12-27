'use client';

import { useTranslations } from 'next-intl';
import { useRef, useState, type CSSProperties, type ReactNode } from 'react';

const SIDES = ['prev', 'next'] as const;
const ARROW = { prev: 'M12.5 4.5L7 10l5.5 5.5', next: 'M7.5 4.5L13 10l-5.5 5.5' } as const;

/**
 * Afiş şeridinin denetimleri (vitrin 1, ADR-0115). Afişler yatay kayan bir listededir: betiksiz de
 * parmakla ve klavyeyle gezilir. Süreyi etkin noktanın dolma animasyonu tutar; bitince sonraki
 * afişe geçilir. Fare üstündeyken, odak içerideyken ya da "Durdur" ile bekler. Azaltılmış hareket
 * tercihinde animasyon yoktur, geçiş de olmaz.
 */
export function HeroCarousel({
  label,
  count,
  seconds,
  children,
}: {
  readonly label: string;
  readonly count: number;
  readonly seconds: number;
  readonly children: ReactNode;
}) {
  const t = useTranslations('web.hero');
  const track = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);

  function go(next: number) {
    const list = track.current;
    if (!list) return;
    const target = (next + count) % count;
    list.scrollTo({ left: target * list.clientWidth });
    setIndex(target);
  }

  return (
    <section
      aria-roledescription={t('role')}
      aria-label={label}
      className="hero relative overflow-hidden rounded-3xl shadow-2xl shadow-black/40"
      data-paused={paused ? 'true' : undefined}
      data-testid="home-hero"
      style={{ '--hero-seconds': `${seconds}s` } as CSSProperties}
    >
      <ul
        ref={track}
        className="hero-track flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none]"
        onScroll={(event) => {
          const list = event.currentTarget;
          if (list.clientWidth > 0) setIndex(Math.round(list.scrollLeft / list.clientWidth));
        }}
        data-testid="hero-track"
      >
        {children}
      </ul>
      {count > 1 ? (
        <div className="absolute inset-x-5 bottom-4 z-10 flex items-center gap-1.5 text-white sm:inset-x-10 sm:bottom-6">
          {Array.from({ length: count }, (_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => go(i)}
              aria-label={t('goTo', { index: i + 1, total: count })}
              aria-current={i === index ? 'true' : undefined}
              className="group grid h-6 min-w-6 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              data-testid="hero-dot"
            >
              <span className="hero-dot">
                {i === index ? (
                  <span className="hero-dot-fill" onAnimationEnd={() => go(i + 1)} />
                ) : null}
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPaused((value) => !value)}
            aria-label={paused ? t('play') : t('pause')}
            className="hero-control motion-reduce:hidden"
            data-testid="hero-pause"
          >
            <svg aria-hidden viewBox="0 0 20 20" width={14} height={14} fill="currentColor">
              <path d={paused ? 'M6 4l10 6-10 6z' : 'M5 4h3.5v12H5zM11.5 4H15v12h-3.5z'} />
            </svg>
          </button>
          <span className="ml-auto flex gap-2 max-sm:hidden">
            {SIDES.map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => go(index + (side === 'next' ? 1 : -1))}
                aria-label={t(side)}
                className="hero-control hero-control-lg"
                data-testid={`hero-${side}`}
              >
                <svg
                  aria-hidden
                  viewBox="0 0 20 20"
                  width={18}
                  height={18}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.25}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d={ARROW[side]} />
                </svg>
              </button>
            ))}
          </span>
        </div>
      ) : null}
    </section>
  );
}
