'use client';

import type { DepartmentId } from '@argus/config';
import { cn } from '@argus/ui';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { FreshProduct, MenuDepartment } from '../../lib/departments';
import { CategoryIcon } from '../world/category-icon';
import { DepartmentPanel, type FreshState } from './department-panel';

/** Fare geçerken yanlışlıkla açılmasın; panelde çapraz giderken bölüm değişmesin. */
const OPEN_DELAY_MS = 110;
const CLOSE_DELAY_MS = 180;
/** Bu genişlikten itibaren panel çubuğun altında, daha darda tam ekran. */
const WIDE = '(min-width: 1024px)';

export interface ShelfLink {
  readonly id: 'drops' | 'best';
  readonly name: string;
  readonly href: string;
  readonly current: boolean;
}

/**
 * Bölüm menüsü (giydirme d4). Çubuktaki bölümler bağlantıdır; fareyle üzerine gelince panelleri
 * açılır. Klavye ve dokunmatik "Kategoriler" düğmesini kullanır: geniş ekranda panel, telefonda tam
 * ekran pencere. Esc ve dışarı tıklama kapatır, odak düğmeye döner.
 */
export function DepartmentMenu({
  departments,
  active,
  shelves,
}: {
  readonly departments: readonly MenuDepartment[];
  readonly active: DepartmentId | null;
  readonly shelves: readonly ShelfLink[];
}) {
  const t = useTranslations('web.departments');
  const locale = useLocale();
  const [open, setOpen] = useState<DepartmentId | null>(null);
  const [selected, setSelected] = useState<DepartmentId>(active ?? departments[0]?.id ?? 'women');
  const [fresh, setFresh] = useState<Partial<Record<DepartmentId, FreshState>>>({});
  /** Tam ekran pencere açık; içeriği yalnızca o zaman çizilir. */
  const [full, setFull] = useState(false);
  const asked = useRef(new Set<DepartmentId>());
  const nav = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const focusPanel = useRef(false);

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clearTimer, []);

  // Yeni gelenler bölüm başına bir kez istenir ve kendi bölümünde saklanır: geç gelen yanıt başka
  // bölümde görünmez.
  function load(id: DepartmentId) {
    if (asked.current.has(id)) return;
    asked.current.add(id);
    fetch(`/api/departments/${id}?locale=${locale}`)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error())))
      .then((data: { items: FreshProduct[] }) =>
        setFresh((known) => ({ ...known, [id]: data.items })),
      )
      .catch(() => {
        asked.current.delete(id);
        setFresh((known) => ({ ...known, [id]: 'failed' }));
      });
  }

  function show(id: DepartmentId) {
    clearTimer();
    setSelected(id);
    setOpen(id);
    load(id);
  }

  function hover(id: DepartmentId, event: PointerEvent) {
    if (event.pointerType !== 'mouse' || !window.matchMedia(WIDE).matches) return;
    clearTimer();
    timer.current = setTimeout(() => show(id), OPEN_DELAY_MS);
  }

  function close() {
    clearTimer();
    setOpen(null);
  }

  function toggle(byKeyboard: boolean) {
    if (!window.matchMedia(WIDE).matches) {
      load(selected);
      setFull(true);
      dialog.current?.showModal();
      return;
    }
    if (open) {
      close();
      return;
    }
    focusPanel.current = byKeyboard;
    show(selected);
  }

  useEffect(() => {
    if (!open) return;
    if (focusPanel.current) {
      focusPanel.current = false;
      document.querySelector<HTMLElement>('#departments-panel [aria-current="true"]')?.focus();
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const inside = nav.current?.contains(document.activeElement);
      setOpen(null);
      if (inside) button.current?.focus();
    };
    const onDown = (event: globalThis.PointerEvent) => {
      if (!nav.current?.contains(event.target as Node)) setOpen(null);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  // Tarayıcıda geri dönünce sayfa açık menüyle gelmesin (geri/ileri önbelleği).
  useEffect(() => {
    const onHide = () => {
      setOpen(null);
      dialog.current?.close();
    };
    window.addEventListener('pagehide', onHide);
    return () => window.removeEventListener('pagehide', onHide);
  }, []);

  if (departments.length === 0) return null;
  const current = departments.find((d) => d.id === selected) ?? departments[0]!;
  const panel = (fullScreen: boolean) => (
    <DepartmentPanel
      idPrefix={fullScreen ? 'full' : 'wide'}
      departments={departments}
      current={current}
      fresh={fresh[current.id] ?? 'loading'}
      onSelect={(id) => {
        clearTimer();
        setSelected(id);
        load(id);
        if (open) setOpen(id);
      }}
      onHover={hover}
      onLeave={clearTimer}
    />
  );
  const item =
    'relative flex items-center whitespace-nowrap px-2 py-3 2xl:px-2.5 text-[0.8125rem] font-semibold transition-colors hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring motion-reduce:transition-none after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:origin-left after:rounded-full after:bg-primary after:transition-transform motion-reduce:after:transition-none';
  const mark = (on: boolean) => (on ? 'text-accent after:scale-x-100' : 'after:scale-x-0');

  return (
    <nav
      ref={nav}
      aria-label={t('label')}
      className="relative z-30 border-b border-border bg-card-solid"
      data-testid="store-toolbar"
      // Kapanma gecikmesi içinde geri dönülürse panel açık kalır.
      onPointerEnter={clearTimer}
      onPointerLeave={(event) => {
        if (event.pointerType !== 'mouse') return;
        clearTimer();
        timer.current = setTimeout(close, CLOSE_DELAY_MS);
      }}
      onBlur={(event) => {
        const next = event.relatedTarget as Node | null;
        if (next && !nav.current?.contains(next)) close();
      }}
    >
      <div className="mx-auto flex max-w-[92rem] items-stretch px-4">
        <button
          ref={button}
          type="button"
          aria-expanded={open !== null}
          aria-controls="departments-panel"
          aria-label={t('open')}
          onClick={(event) => toggle(event.detail === 0)}
          className={cn(item, 'shrink-0 gap-2 pl-0 pr-3', mark(false))}
          data-testid="departments-button"
        >
          <svg
            aria-hidden
            viewBox="0 0 20 20"
            width={18}
            height={18}
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
          >
            <path d="M3 5h14M3 10h14M3 15h14" />
          </svg>
          {t('all')}
        </button>
        <ul
          className="flex min-w-0 flex-1 overflow-x-auto pr-6 [mask-image:linear-gradient(to_right,#000_calc(100%-1.5rem),transparent)] [scrollbar-width:none]"
          data-testid="departments-bar"
        >
          {departments.map((department) => (
            <li
              key={department.id}
              onPointerEnter={(event) => hover(department.id, event)}
              onPointerLeave={clearTimer}
            >
              <a
                href={department.href}
                aria-current={active === department.id ? 'page' : undefined}
                className={cn(
                  item,
                  'flex-col gap-1.5 py-2.5 text-xs',
                  mark(open ? open === department.id : active === department.id),
                )}
                data-testid={`department-${department.id}`}
              >
                <CategoryIcon
                  icon={department.icon}
                  tint={department.tint}
                  className="size-9 rounded-xl"
                />
                {department.name}
              </a>
            </li>
          ))}
        </ul>
        <ul className="flex shrink-0 items-center gap-1 pl-2 max-lg:hidden" onPointerEnter={close}>
          {shelves.map((shelf) => (
            <li key={shelf.id}>
              <a
                href={shelf.href}
                aria-current={shelf.current ? 'page' : undefined}
                className={cn(
                  'flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1 text-[0.8125rem] font-semibold transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
                  shelf.current ? 'border-primary bg-primary/15' : 'border-border bg-muted',
                )}
                data-testid={`shelf-${shelf.id}`}
              >
                <span
                  aria-hidden
                  className={cn(
                    'size-1.5 rounded-full',
                    shelf.id === 'drops' ? 'bg-danger' : 'bg-primary',
                  )}
                />
                {shelf.name}
              </a>
            </li>
          ))}
        </ul>
      </div>

      <div
        id="departments-panel"
        hidden={!open}
        className="absolute inset-x-0 top-full px-4 max-lg:hidden"
        data-testid="departments-panel"
      >
        {open ? (
          <div className="mx-auto max-h-[calc(100dvh-13rem)] max-w-[92rem] overflow-y-auto rounded-b-2xl border border-t-0 border-border bg-card-solid shadow-2xl shadow-black/50">
            {panel(false)}
          </div>
        ) : null}
      </div>

      <dialog
        ref={dialog}
        aria-labelledby="departments-title"
        onClose={() => setFull(false)}
        data-fullscreen
        className="m-0 h-dvh max-h-none w-full max-w-none bg-card-solid p-0 text-foreground open:flex open:flex-col"
        data-testid="departments-dialog"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-band px-4 py-3 text-band-foreground">
          <h2 id="departments-title" className="text-lg font-bold">
            {t('all')}
          </h2>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="flex size-10 items-center justify-center rounded-full hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label={t('close')}
            data-testid="departments-close"
          >
            <svg
              aria-hidden
              viewBox="0 0 20 20"
              width={20}
              height={20}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
            >
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>
        <ul className="flex shrink-0 gap-2 border-b border-border px-4 py-2">
          {shelves.map((shelf) => (
            <li key={shelf.id} className="flex-1">
              <a
                href={shelf.href}
                className="block rounded-full border border-border bg-muted px-3 py-2 text-center text-sm font-semibold"
              >
                {shelf.name}
              </a>
            </li>
          ))}
        </ul>
        <div className="min-h-0 flex-1">{full ? panel(true) : null}</div>
      </dialog>
    </nav>
  );
}
