'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { hideBrand, hideListing, isHidden, showAgain } from '../../lib/hidden-cards';
import { useHidden } from './use-hidden';

const ITEM =
  'w-full rounded-lg px-3 py-2.5 text-left text-sm font-medium hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * Ana sayfa rafındaki kart (ADR-0150): köşedeki düğmeyle ürün ya da markası gizlenir. Gizlenen
 * kartın yerinde "geri al" durur; aynı markanın öbür kartları hemen kalkar.
 */
export function HideableCard({
  id,
  title,
  brand,
  className,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly brand?: string | undefined;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  const t = useTranslations('web.hidden');
  const [hidden, write] = useHidden();
  const [open, setOpen] = useState(false);
  /** Bu kartta seçilen işlem: yerinde "geri al" gösterilir. */
  const [chosen, setChosen] = useState<'listing' | 'brand' | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLLIElement>(null);
  const undo = useRef<HTMLButtonElement>(null);
  const menu = useId();

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
        button.current?.focus();
      } else if (root.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.removeEventListener('pointerdown', close);
    };
  }, [open]);
  useEffect(() => {
    if (chosen) undo.current?.focus({ preventScroll: true });
  }, [chosen]);

  const gone = isHidden(hidden, { id, brand });
  if (gone && !chosen) return null;
  if (gone) {
    return (
      <li className={className} data-testid="card-hidden">
        <div
          role="status"
          className="flex h-full min-h-40 w-full flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border bg-muted/40 p-4 text-center text-sm text-muted-foreground"
        >
          <p>{chosen === 'brand' && brand ? t('brandGone', { brand }) : t('gone')}</p>
          <button
            ref={undo}
            type="button"
            onClick={() => {
              setChosen(null);
              write(showAgain(hidden, { id, brand }));
            }}
            className="rounded-full border border-border px-4 py-2 font-semibold text-foreground hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            data-testid="card-hidden-undo"
          >
            {t('undo')}
          </button>
        </div>
      </li>
    );
  }
  const hide = (kind: 'listing' | 'brand') => {
    setOpen(false);
    setChosen(kind);
    write(kind === 'brand' && brand ? hideBrand(hidden, brand) : hideListing(hidden, id));
  };
  return (
    <li ref={root} className={cn('relative', className)}>
      {children}
      <button
        ref={button}
        type="button"
        aria-label={t('menu', { title })}
        aria-expanded={open}
        aria-controls={menu}
        onClick={() => setOpen(!open)}
        className="absolute right-2 top-2 z-10 grid size-9 place-items-center rounded-full bg-black/55 text-white transition-colors hover:bg-black/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
        data-testid="card-menu"
      >
        <svg aria-hidden viewBox="0 0 20 20" width={18} height={18} fill="currentColor">
          <circle cx="4" cy="10" r="1.7" />
          <circle cx="10" cy="10" r="1.7" />
          <circle cx="16" cy="10" r="1.7" />
        </svg>
      </button>
      <div
        id={menu}
        hidden={!open}
        className="absolute inset-x-2 top-12 z-10 rounded-xl border border-border bg-card-solid p-1.5 shadow-xl shadow-black/40"
      >
        <button
          type="button"
          className={ITEM}
          onClick={() => hide('listing')}
          data-testid="card-hide-listing"
        >
          {t('listing')}
        </button>
        {brand ? (
          <button
            type="button"
            className={ITEM}
            onClick={() => hide('brand')}
            data-testid="card-hide-brand"
          >
            {t('brand', { brand })}
          </button>
        ) : null}
      </div>
    </li>
  );
}
