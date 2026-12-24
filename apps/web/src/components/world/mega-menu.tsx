'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { Link } from '../../i18n/navigation';
import type { CategoryNode } from '../../lib/listing-api';

/** Fare panelden çıkınca kapanmadan önceki bekleme (köşeden geçişte titremesin). */
const CLOSE_DELAY_MS = 150;

/**
 * Mega menü (giydirme c, ızgara şablonlu dünya): şeritte her kök bir açılır düğme, yanında ilk
 * seviye alt kategori bağlantıları (dar ekranda yatay kayar). Panel kökün alt kategorilerini ve
 * onların altlarını iki sütunda gösterir. Fareyle üzerine gelince, dokunmatikte ve klavyede
 * tıklayınca açılır; Esc ve dışarı tıklama kapatır, Esc odağı düğmeye döndürür.
 */
export function MegaMenu({
  roots,
  label,
}: {
  readonly roots: readonly CategoryNode[];
  readonly label: string;
}) {
  const t = useTranslations('web.worlds.mega');
  const [open, setOpen] = useState<string | null>(null);
  const nav = useRef<HTMLElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const buttons = useRef(new Map<string, HTMLButtonElement>());
  // Düğmeye son basan işaretçi: fare tıklaması paneli kapatmaz (fare üstünde zaten açıktır).
  const pointer = useRef<string | null>(null);
  // Klavyeyle açılınca odak panelin ilk bağlantısına geçer.
  const focusPanel = useRef(false);

  useEffect(() => {
    if (!open || !focusPanel.current) return;
    focusPanel.current = false;
    document.getElementById(`mega-${open}`)?.querySelector<HTMLElement>('a')?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      const button = buttons.current.get(open!);
      setOpen(null);
      button?.focus();
    }
    function onDown(event: globalThis.PointerEvent) {
      if (nav.current && !nav.current.contains(event.target as Node)) setOpen(null);
    }
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  useEffect(() => () => clearTimer(), []);

  function clearTimer() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }

  function hoverOpen(id: string, event: PointerEvent) {
    if (event.pointerType !== 'mouse') return;
    clearTimer();
    setOpen(id);
  }

  function hoverClose(event: PointerEvent) {
    if (event.pointerType !== 'mouse') return;
    clearTimer();
    timer.current = setTimeout(() => setOpen(null), CLOSE_DELAY_MS);
  }

  function press(id: string, event: MouseEvent<HTMLButtonElement>) {
    const by = pointer.current;
    pointer.current = null;
    if (by === 'mouse') {
      setOpen(id);
      return;
    }
    // `detail === 0`: klavyeyle (Enter, Boşluk) basıldı.
    if (event.detail === 0 && open !== id) focusPanel.current = true;
    setOpen((value) => (value === id ? null : id));
  }

  if (roots.length === 0) return null;
  const current = roots.find((root) => root.id === open) ?? null;

  return (
    <nav
      ref={nav}
      aria-label={label}
      className="relative z-30 border-b border-border/60 bg-card/80 backdrop-blur"
      data-testid="world-strip"
      onPointerLeave={hoverClose}
      onPointerEnter={clearTimer}
      onBlur={(event) => {
        // Odak menünün dışına çıkınca panel kapanır.
        const next = event.relatedTarget as Node | null;
        if (next && !nav.current?.contains(next)) setOpen(null);
      }}
    >
      <ul className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 py-2 text-sm">
        {roots.flatMap((root) => [
          <li key={root.id} onPointerEnter={(event) => hoverOpen(root.id, event)}>
            <button
              ref={(element) => {
                if (element) buttons.current.set(root.id, element);
                else buttons.current.delete(root.id);
              }}
              type="button"
              aria-expanded={open === root.id}
              aria-controls={`mega-${root.id}`}
              onPointerDown={(event) => {
                pointer.current = event.pointerType;
              }}
              onClick={(event) => press(root.id, event)}
              className="flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 font-semibold hover:bg-muted aria-expanded:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              data-testid={`mega-${root.key}`}
            >
              {root.name}
              <svg
                aria-hidden
                viewBox="0 0 20 20"
                width={14}
                height={14}
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className={`transition-transform motion-reduce:transition-none ${
                  open === root.id ? 'rotate-180' : ''
                }`}
              >
                <path d="M5 8l5 5 5-5" />
              </svg>
            </button>
          </li>,
          ...root.children.slice(0, 6).map((child) => (
            <li key={child.id}>
              <Link
                href={{ pathname: '/[...path]', params: { path: [root.slug, child.slug] } }}
                className="block whitespace-nowrap rounded-full px-3 py-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                {child.name}
              </Link>
            </li>
          )),
        ])}
      </ul>

      {roots.map((root) => (
        <div
          key={root.id}
          id={`mega-${root.id}`}
          hidden={current?.id !== root.id}
          className="absolute inset-x-0 top-full border-b border-border bg-card-solid shadow-2xl shadow-black/30"
          data-testid="mega-panel"
        >
          <div className="mx-auto grid max-w-7xl gap-6 px-4 py-5 sm:grid-cols-[1fr_14rem]">
            <ul className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
              {root.children.map((child) => (
                <li key={child.id} className="flex flex-col gap-1">
                  <Link
                    href={{ pathname: '/[...path]', params: { path: [root.slug, child.slug] } }}
                    onClick={() => setOpen(null)}
                    className="font-semibold hover:text-info hover:underline"
                  >
                    {child.name}
                  </Link>
                  {child.children.length > 0 ? (
                    <ul className="flex flex-col gap-0.5 text-muted-foreground">
                      {child.children.map((leaf) => (
                        <li key={leaf.id}>
                          <Link
                            href={{
                              pathname: '/[...path]',
                              params: { path: [root.slug, child.slug, leaf.slug] },
                            }}
                            onClick={() => setOpen(null)}
                            className="hover:text-foreground hover:underline"
                          >
                            {leaf.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
            <Link
              href={{ pathname: '/[...path]', params: { path: [root.slug] } }}
              onClick={() => setOpen(null)}
              className="flex flex-col justify-end rounded-xl bg-gradient-to-br from-trust/25 to-info/25 p-4 font-semibold ring-1 ring-border transition hover:ring-trust motion-safe:hover:-translate-y-0.5"
              data-testid="mega-all"
            >
              <span className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
                {t('explore')}
              </span>
              {t('all', { name: root.name })}
            </Link>
          </div>
        </div>
      ))}
    </nav>
  );
}
