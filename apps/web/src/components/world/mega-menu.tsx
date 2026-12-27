'use client';

import { categoryLook, withoutStoreOnly } from '@argus/config';
import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react';
import { Link } from '../../i18n/navigation';
import type { CategoryNode } from '../../lib/listing-api';
import { CategoryIcon } from './category-icon';
import { STRIP_ITEM, STRIP_LIST, STRIP_NAV } from './strip';

/** Fare panelden çıkınca kapanmadan önceki bekleme (köşeden geçişte titremesin). */
const CLOSE_DELAY_MS = 150;
/** Başlıksız (yaprak) sütunda en fazla bu kadar bağlantı. */
const LEAVES_PER_COLUMN = 6;

/**
 * Mega menü (giydirme c, ızgara şablonlu dünya): şeritte her ilk seviye kategori renkli simgeli bir
 * açılır düğme (dar ekranda yatay kayar). Panel kökün alt kategorilerini ve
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

  // Şeritte dünyanın ilk seviye kategorileri (Kadın, Erkek, Elektronik …): dolap düzeni.
  const entries = withoutStoreOnly(roots).flatMap((root) =>
    root.children.map((child) => ({ root, child })),
  );
  if (entries.length === 0) return null;

  return (
    <nav
      ref={nav}
      aria-label={label}
      className={STRIP_NAV}
      data-testid="world-strip"
      onPointerLeave={hoverClose}
      onPointerEnter={clearTimer}
      onBlur={(event) => {
        // Odak menünün dışına çıkınca panel kapanır.
        const next = event.relatedTarget as Node | null;
        if (next && !nav.current?.contains(next)) setOpen(null);
      }}
    >
      <ul className={STRIP_LIST}>
        {entries.map(({ root, child }) => (
          <li
            key={child.id}
            onPointerEnter={(event) => hoverOpen(child.id, event)}
            className="flex min-w-24 flex-1 shrink-0"
          >
            <button
              ref={(element) => {
                if (element) buttons.current.set(child.id, element);
                else buttons.current.delete(child.id);
              }}
              type="button"
              aria-expanded={open === child.id}
              aria-controls={`mega-${child.id}`}
              onPointerDown={(event) => {
                pointer.current = event.pointerType;
              }}
              onClick={(event) => press(child.id, event)}
              className={cn(STRIP_ITEM, 'aria-expanded:bg-muted')}
              data-testid={`mega-${child.key}`}
              data-root={root.key}
            >
              <CategoryIcon {...categoryLook(child.key, child.icon)} />
              <span className="inline-flex items-center gap-1">
                {child.name}
                <svg
                  aria-hidden
                  viewBox="0 0 20 20"
                  width={12}
                  height={12}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  className={`shrink-0 transition-transform motion-reduce:transition-none ${
                    open === child.id ? 'rotate-180' : ''
                  }`}
                >
                  <path d="M5 8l5 5 5-5" />
                </svg>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {entries.map(({ root, child }) => {
        const base = [root.slug, child.slug];
        // Alt kategorisi olanlar başlıklı sütun; yapraklar başlıksız sütunlara bölünür.
        const groups = child.children.filter((node) => node.children.length > 0);
        const leaves = child.children.filter((node) => node.children.length === 0);
        const leafColumns = Array.from(
          { length: Math.ceil(leaves.length / LEAVES_PER_COLUMN) },
          (_, i) => leaves.slice(i * LEAVES_PER_COLUMN, (i + 1) * LEAVES_PER_COLUMN),
        );
        const close = () => setOpen(null);
        return (
          <div
            key={child.id}
            id={`mega-${child.id}`}
            hidden={open !== child.id}
            className="absolute inset-x-0 top-full px-4 pt-2"
            data-testid="mega-panel"
          >
            <div className="mx-auto flex max-w-7xl flex-col gap-5 rounded-2xl border border-border bg-card-solid p-6 shadow-2xl shadow-black/40">
              <div className="grid grid-cols-2 gap-x-8 gap-y-6 text-sm sm:grid-cols-3 lg:grid-cols-4">
                {groups.map((group) => (
                  <div key={group.id} className="flex flex-col gap-2">
                    <Link
                      href={{ pathname: '/[...path]', params: { path: [...base, group.slug] } }}
                      onClick={close}
                      className="text-xs font-bold uppercase tracking-widest text-muted-foreground hover:text-foreground"
                    >
                      {group.name}
                    </Link>
                    <ul className="flex flex-col gap-1.5">
                      {group.children.map((leaf) => (
                        <li key={leaf.id}>
                          <Link
                            href={{
                              pathname: '/[...path]',
                              params: { path: [...base, group.slug, leaf.slug] },
                            }}
                            onClick={close}
                            className="hover:text-trust hover:underline"
                          >
                            {leaf.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
                {leafColumns.map((column) => (
                  <ul key={column[0]!.id} className="flex flex-col gap-1.5">
                    {column.map((leaf) => (
                      <li key={leaf.id}>
                        <Link
                          href={{ pathname: '/[...path]', params: { path: [...base, leaf.slug] } }}
                          onClick={close}
                          className="hover:text-trust hover:underline"
                        >
                          {leaf.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
              <Link
                href={{ pathname: '/[...path]', params: { path: base } }}
                onClick={close}
                className="inline-flex items-center gap-1.5 self-end rounded-full bg-trust/15 px-4 py-1.5 text-sm font-semibold text-trust transition hover:bg-trust/25"
                data-testid="mega-all"
              >
                {t('all', { name: child.name })}
                <svg
                  aria-hidden
                  viewBox="0 0 20 20"
                  width={14}
                  height={14}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <path d="M4 10h11M11 5l5 5-5 5" />
                </svg>
              </Link>
            </div>
          </div>
        );
      })}
    </nav>
  );
}
