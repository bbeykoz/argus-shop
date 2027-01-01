'use client';

import { cn } from '@argus/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

const WIDE = '(min-width: 768px)';
const GAP = 8;

/**
 * Araç çubuğu düğmesi ve paneli (giydirme b3). Tarayıcının `popover` özelliğiyle açılır: betik
 * yüklenmeden de çalışır, Esc ve dışarı tıklama kapatır, odak düğmeye döner. Geniş ekranda
 * düğmenin altında, telefonda alttan açılan panel.
 */
export function ToolbarPopover({
  id,
  label,
  value,
  quiet = false,
  onOpen,
  children,
}: {
  readonly id: string;
  readonly label: string;
  /** Seçili süzgecin kısa yazılışı; seçim yoksa null. */
  readonly value: string | null;
  /** Değer varsayılandır: yazılır ama seçilmiş gibi vurgulanmaz. */
  readonly quiet?: boolean;
  readonly onOpen?: () => void;
  readonly children: ReactNode;
}) {
  const t = useTranslations('web.search.toolbar');
  const panelId = useId();
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  // Panel üst katmandadır, yan kayan çubuğa göre konumlanamaz: yeri düğmeden hesaplanır.
  useEffect(() => {
    if (!open) return;
    const place = () => {
      const box = panel.current;
      const anchor = button.current?.getBoundingClientRect();
      if (!box || !anchor) return;
      if (!window.matchMedia(WIDE).matches) {
        box.style.removeProperty('left');
        box.style.removeProperty('top');
        return;
      }
      const left = Math.min(anchor.left, window.innerWidth - box.offsetWidth - GAP);
      const below = anchor.bottom + GAP;
      const top = Math.min(below, Math.max(GAP, window.innerHeight - box.offsetHeight - GAP));
      box.style.left = `${Math.max(GAP, left)}px`;
      box.style.top = `${top}px`;
    };
    place();
    window.addEventListener('scroll', place, { passive: true, capture: true });
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, { capture: true });
      window.removeEventListener('resize', place);
    };
  }, [open]);

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={panelId}
        aria-haspopup="dialog"
        className={cn(
          'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 py-2 text-[0.8125rem] font-semibold transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
          value && !quiet ? 'border-primary bg-primary/15' : 'border-border bg-card-solid',
          open && 'border-primary',
        )}
        data-testid={`toolbar-${id}`}
      >
        {label}
        {value ? <span className={cn('font-bold', !quiet && 'text-accent')}>{value}</span> : null}
        <svg
          aria-hidden
          viewBox="0 0 12 12"
          width={10}
          height={10}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          className={cn('transition-transform motion-reduce:transition-none', open && 'rotate-180')}
        >
          <path d="M2 4.5l4 4 4-4" />
        </svg>
      </button>
      <div
        ref={panel}
        id={panelId}
        popover="auto"
        role="dialog"
        aria-label={label}
        onToggle={(event) => {
          const next = event.newState === 'open';
          setOpen(next);
          if (next) onOpen?.();
        }}
        className="toolbar-panel fixed m-0 border border-border bg-card-solid p-0 text-foreground shadow-2xl shadow-black/50"
        data-testid={`toolbar-panel-${id}`}
      >
        <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-2.5">
          <p className="font-semibold">{label}</p>
          <button
            type="button"
            popoverTarget={panelId}
            popoverTargetAction="hide"
            aria-label={t('close')}
            className="flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <svg
              aria-hidden
              viewBox="0 0 20 20"
              width={16}
              height={16}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
            >
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </div>
        {children}
      </div>
    </>
  );
}

/** Panelin GET formu: diğer süzgeçler gizli alanlarda kalır, sayfa düzgün adrese yönlendirir. */
export interface PanelForm {
  readonly action: string;
  readonly hidden: readonly (readonly [string, string])[];
  /** Bu süzgeç olmadan sayfanın adresi. */
  readonly resetHref: string;
}

export function HiddenFields({ form }: { readonly form: PanelForm }) {
  return form.hidden.map(([name, value], index) => (
    <input key={`${name}-${index}`} type="hidden" name={name} value={value} />
  ));
}
