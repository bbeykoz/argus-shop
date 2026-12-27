'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** En büyük eğim (derece). */
const MAX_TILT = 14;

/**
 * İçindeki afişler fareyle üç boyutlu eğilir; parıltı ve sayfanın ortam ışığı imlecin altındaki
 * oyunu izler (giydirme e1). Tek dinleyici bütün duvara yeter; değerler CSS değişkenidir, React
 * yeniden çizmez. Dokunmatikte ve "hareketi azalt" tercihinde çalışmaz.
 */
export function TiltArea({
  children,
  className,
}: {
  readonly children: ReactNode;
  readonly className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const area = ref.current;
    if (!area) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let active: HTMLElement | null = null;
    let frame = 0;
    let last: PointerEvent | null = null;

    const release = () => {
      if (!active) return;
      for (const name of ['--rx', '--ry', '--mx', '--my']) active.style.removeProperty(name);
      delete active.dataset.active;
      active = null;
    };
    const paint = () => {
      frame = 0;
      if (!last || !(last.target instanceof Element)) return;
      // Bağlantının tamamı afişi eğer: yazının üstünde de tepki verir.
      const poster =
        last.target.closest<HTMLElement>('[data-poster]') ??
        last.target.closest('a')?.querySelector<HTMLElement>('[data-poster]') ??
        null;
      if (poster !== active) release();
      if (!poster) return;
      active = poster;
      // Eğilen kutu değil, yerinde duran üst öğe ölçülür: kenarda titreme olmaz.
      const box = (poster.parentElement ?? poster).getBoundingClientRect();
      const x = Math.min(1, Math.max(0, (last.clientX - box.left) / box.width));
      const y = Math.min(1, Math.max(0, (last.clientY - box.top) / box.height));
      poster.dataset.active = '';
      poster.style.setProperty('--ry', `${((x - 0.5) * 2 * MAX_TILT).toFixed(2)}deg`);
      poster.style.setProperty('--rx', `${((0.5 - y) * 2 * MAX_TILT).toFixed(2)}deg`);
      poster.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
      poster.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
      area.style.setProperty('--ambient-hue', poster.style.getPropertyValue('--gp-hue'));
    };
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || calm.matches) return;
      last = event;
      frame ||= requestAnimationFrame(paint);
    };
    const leave = () => {
      last = null;
      release();
    };
    area.addEventListener('pointermove', move);
    area.addEventListener('pointerleave', leave);
    return () => {
      area.removeEventListener('pointermove', move);
      area.removeEventListener('pointerleave', leave);
      cancelAnimationFrame(frame);
      release();
    };
  }, []);
  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
